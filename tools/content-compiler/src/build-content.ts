/**
 * 一覧xlsx → 検査済みのコンテンツJSON（P2-02〜P2-05、P2-14、P2-15）
 * 使い方: pnpm content:build   （CONTENT_CHANNEL=production で承認済みの文だけにする）
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ContentBundleSchema,
  type ConsultDictEntry,
  type ContentBundle,
  type NonverbalSign,
  type QuickButton,
} from '@yorisoi/content-schema';
import { lintUtteranceText } from '@yorisoi/content-rules';
import { readWorkbook } from './xlsx';
import {
  IssueLog,
  checkReferences,
  parseAdvices,
  parseBehaviors,
  parseCategories,
  parseConsultDict,
  parseEmotions,
  parseScenes,
  parseTemplates,
  parseUtteranceDict,
  type ConditionMapEntry,
  type TemplateEdit,
} from './parse';
import { coverageReport, reviewReport } from './report';
import { buildEmbeddingIndex, loadEmbedder, modelsAvailable } from './embed-index';
import { fileEntry, readModelsManifest, signRelease, type ReleaseManifest } from './release';
import { mergeValidation180, type Validation180Map } from './validation180';

const ROOT = resolve(import.meta.dirname, '../../..');
const SRC = resolve(ROOT, 'content/source');
const OUT = resolve(ROOT, 'content/build');
const PUBLIC = resolve(ROOT, 'apps/web/public/content');
const MODELS = resolve(ROOT, '.cache/models');

const readJson = <T>(name: string): T => JSON.parse(readFileSync(resolve(SRC, name), 'utf8')) as T;
const omitComment = <T extends object>(o: T): T => {
  const c = { ...o } as Record<string, unknown>;
  delete c.$comment;
  return c as T;
};

/** 症状のラベル語（「物盗られ妄想」など）だけの括弧書きは、画面の題から外す（CLAUDE.md：本人を尊重する語）。元の題は sourceTitle に残す */
const EXTRA_LABELS = ['過食', '物盗られ妄想', '妄想', '幻覚', '不穏', '失語', '帰宅願望', '徘徊'];
/** 本文で、かぎかっこで引用していない「物盗られ妄想」は、本人の気持ちの言い方にする */
const BODY_WORDS: [RegExp, string][] = [[/(?<!「)物盗られ妄想(?!」)/gu, '「盗られた」という不安']];
const BODY_FIELDS = ['feelings', 'checks', 'points', 'avoid', 'environment', 'ifNotWorking', 'consultGuide'] as const;

export function respectfulTitles<T extends { id: string; title: string; sourceTitle?: string }>(advices: T[], behaviors: { labelWords: string[] }[], log?: IssueLog): T[] {
  const labels = new Set([...behaviors.flatMap((b) => b.labelWords), ...EXTRA_LABELS]);
  const soften = (x: string) => BODY_WORDS.reduce((t, [re, to]) => t.replace(re, to), x);
  return advices.map((orig) => {
    const a = { ...orig } as T & Record<(typeof BODY_FIELDS)[number], string | string[]>;
    for (const k of BODY_FIELDS) {
      const v = a[k];
      if (typeof v === 'string') a[k] = soften(v);
      else if (Array.isArray(v)) a[k] = v.map(soften);
    }
    const title = a.title
      .replace(/[（(]([^（）()]+)[）)]/gu, (all, inner: string) => (inner.split(/[・、,]/u).every((w) => labels.has(w.trim())) ? '' : all))
      .trim();
    if (title === a.title) return a as T;
    log?.warn(a.id, `題からラベル語を外しました（${a.title} → ${title}）`);
    return { ...a, title, sourceTitle: a.title } as T;
  });
}

export async function buildContent(channel: 'demo' | 'production'): Promise<{ bundle: ContentBundle; log: IssueLog }> {
  const log = new IssueLog();
  const wb = await readWorkbook(resolve(SRC, 'initial-list.xlsx'));
  const sheet = (name: string) => {
    const s = wb.get(name);
    if (!s) throw new Error(`シート「${name}」がありません`);
    return s;
  };

  const labels = readJson<{ categories: Record<string, string>; emotions: Record<string, string> }>(
    'display-labels.json',
  );
  let categories = parseCategories(sheet('②発話カテゴリ'), labels.categories, log);
  const emotions = parseEmotions(sheet('②感情'), labels.emotions, log);
  const scenes = parseScenes(sheet('③介護場面'));
  const behaviors = parseBehaviors(sheet('③行動'));
  let templates = parseTemplates(
    sheet('①定型文ライブラリ'),
    {
      conditionMap: omitComment(readJson<Record<string, ConditionMapEntry>>('condition-map.json')),
      edits: omitComment(readJson<Record<string, TemplateEdit>>('template-edits.draft.json')),
      expected: omitComment(readJson<Record<string, string[]>>('expected-utterances.draft.json')),
      categories,
    },
    log,
  );
  let advices = parseAdvices(sheet('①ケース別アドバイス'), templates, scenes, log);
  let utteranceDict = parseUtteranceDict(sheet('①言いかえ辞書_発話'), log);
  let consultDict = parseConsultDict(sheet('③言いかえ辞書_状況相談'), log);

  // 一覧（バリデーション会話180例版）を足す（P11-08）
  const v180 = mergeValidation180(
    await readWorkbook(resolve(SRC, 'validation-180.xlsx')),
    { categories, templates, utteranceDict, advices, consultDict },
    omitComment(readJson<Validation180Map>('validation-180-map.json')),
    log,
  );
  ({ categories, templates, utteranceDict, advices, consultDict } = v180);
  log.warn('180例版', `定型文${v180.added.templates}・カテゴリの例${v180.added.examples}・辞書${v180.added.dict}・アドバイス${v180.added.advices}・相談の辞書${v180.added.consult}を足しました（同じ文・差し込めない文${v180.added.skipped}件は除外）`);
  advices = respectfulTitles(advices, behaviors, log);
  // 一覧にない、場面・行動の基本の言葉（P2-12 の原案）
  const extra = readJson<{ terms: Omit<ConsultDictEntry, 'adviceIds' | 'note'>[] }>('consult-terms.json').terms;
  const known = new Set(consultDict.map((d) => d.input));
  for (const t of extra) if (!known.has(t.input)) consultDict.push({ ...t, adviceIds: [], note: '補足（原案）' });
  checkReferences(
    { categories, emotions, scenes, behaviors, templates, advices, utteranceDict, consultDict },
    log,
  );

  // 応対ルールの検査（P2-04・P2-05）。誤りは監修で直すまで「デモ版」でも配信しない
  const excluded: string[] = [];
  for (const t of templates) {
    for (const [field, text] of [
      ['本文', t.text],
      ['差し込みなしの文', t.textPlain],
    ] as const) {
      if (!text) continue;
      for (const f of lintUtteranceText(text)) {
        const msg = `${t.id}（${field}）${f.message}${f.match ? `：「${f.match}」` : ''}`;
        if (f.severity === 'error') {
          log.error(`応対ルール ${f.rule}`, msg);
          if (!excluded.includes(t.id)) excluded.push(t.id);
        } else {
          log.warn(`応対ルール ${f.rule}`, msg);
        }
      }
    }
  }
  if (excluded.length) templates = templates.filter((t) => !excluded.includes(t.id));

  if (channel === 'production') {
    const before = templates.length;
    templates = templates.filter((t) => t.review.approvedAt);
    log.warn('本番配信', `未承認の定型文 ${before - templates.length} 件を除きました`);
  }

  const nonverbal = readJson<{ signs: NonverbalSign[]; quickButtons: QuickButton[] }>('nonverbal.json');
  const draft = {
    schemaVersion: 1 as const,
    contentVersion: '',
    generatedAt: '',
    channel,
    categories,
    emotions,
    scenes,
    behaviors,
    templates,
    advices,
    utteranceDict,
    consultDict,
    safety: omitComment(readJson<object>('safety-lexicon.json')),
    rephrase: omitComment(readJson<object>('rephrase.json')),
    nonverbal: nonverbal.signs,
    quickButtons: nonverbal.quickButtons,
    scoring: omitComment(readJson<object>('scoring.json')),
    safetyUpdate: Boolean(readJson<{ safetyUpdate: boolean }>('release.json').safetyUpdate),
  };
  const hash = createHash('sha256').update(JSON.stringify(draft)).digest('hex');
  draft.contentVersion = `c-${hash.slice(0, 12)}`;
  draft.generatedAt = new Date().toISOString();

  const parsed = ContentBundleSchema.safeParse(draft);
  if (!parsed.success) {
    for (const issue of parsed.error.issues.slice(0, 50)) {
      log.error('スキーマ', `${issue.path.join('.')}: ${issue.message}`);
    }
    throw Object.assign(new Error('スキーマの検査に失敗しました'), { log });
  }
  return { bundle: parsed.data, log };
}

async function main(): Promise<void> {
  const channel = process.env.CONTENT_CHANNEL === 'production' ? 'production' : 'demo';
  const { bundle, log } = await buildContent(channel);
  const json = JSON.stringify(bundle);
  mkdirSync(OUT, { recursive: true });
  mkdirSync(PUBLIC, { recursive: true });
  writeFileSync(resolve(OUT, 'content.json'), JSON.stringify(bundle, null, 2));
  writeFileSync(resolve(PUBLIC, 'content.json'), json);
  const files = [fileEntry('content.json', json)];

  // 埋め込み（P2-13）。モデルがない環境では作らず、アプリは辞書と語の一致だけで動く
  if (modelsAvailable(MODELS)) {
    const t0 = performance.now();
    const embedder = await loadEmbedder(MODELS);
    const { index, bytes } = await buildEmbeddingIndex(bundle, embedder);
    const sha256 = fileEntry('embeddings.bin', bytes).sha256;
    const indexJson = JSON.stringify({ ...index, sha256 });
    writeFileSync(resolve(PUBLIC, 'embeddings.bin'), bytes);
    writeFileSync(resolve(PUBLIC, 'embeddings.json'), indexJson);
    files.push(fileEntry('embeddings.bin', bytes), fileEntry('embeddings.json', indexJson));
    console.log(`embeddings: ${index.rows}行 × ${index.dim}次元（${(bytes.length / 1024).toFixed(0)}KB、${((performance.now() - t0) / 1000).toFixed(1)}秒）`);
  } else if (process.env.REQUIRE_EMBEDDINGS === '1') {
    throw new Error('埋め込みモデルがありません（pnpm models:fetch を先に実行）');
  } else {
    console.warn('埋め込みモデルがないため、埋め込みを作りませんでした（pnpm models:fetch）');
  }

  // 署名付きの manifest（P2-14）
  const manifest: ReleaseManifest = {
    version: 1,
    contentVersion: bundle.contentVersion,
    channel: bundle.channel,
    safetyUpdate: bundle.safetyUpdate,
    generatedAt: bundle.generatedAt,
    files,
    models: readModelsManifest(resolve(ROOT, 'apps/web/public/models/models-manifest.json')),
  };
  const { signature, publicKey } = await signRelease(manifest);
  writeFileSync(resolve(PUBLIC, 'content-manifest.json'), JSON.stringify({ manifest, signature }, null, 2));
  writeFileSync(resolve(OUT, 'content-public-key.json'), JSON.stringify(publicKey));
  mkdirSync(resolve(ROOT, 'docs/content'), { recursive: true });
  writeFileSync(resolve(ROOT, 'docs/content/review.md'), reviewReport(bundle, log));
  writeFileSync(resolve(ROOT, 'docs/content/coverage.md'), coverageReport(bundle));

  const warns = log.issues.filter((i) => i.severity === 'warn').length;
  console.log(
    `content ${bundle.contentVersion} (${channel}): 定型文${bundle.templates.length} アドバイス${bundle.advices.length} カテゴリ${bundle.categories.length} 辞書${bundle.utteranceDict.length}+${bundle.consultDict.length} / 誤り${log.errorCount} 注意${warns}`,
  );
  for (const i of log.issues.filter((x) => x.severity === 'error')) console.error(`ERROR ${i.where}: ${i.message}`);
  // 応対ルールの誤りは該当の文を除いて続ける（レビュー表に載せる）。構造の誤りは失敗にする
  const structural = log.issues.filter((i) => i.severity === 'error' && !i.where.startsWith('応対ルール'));
  if (structural.length) process.exit(1);
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('build-content.ts')) {
  main().catch((e: unknown) => {
    const log = (e as { log?: IssueLog }).log;
    if (log) for (const i of log.issues) console.error(`${i.severity} ${i.where}: ${i.message}`);
    console.error(e);
    process.exit(1);
  });
}
