/**
 * 判断型AIの評価（P9-01）：content/eval の発話で、カテゴリの正解率（上位1・3）、自信なしの割合、
 * 安全チェックの検出率と誤通知、状況相談の的中率を出し、docs/eval/report.md に書く。
 * 埋め込みのモデル（pnpm models:fetch）があれば、語の一致だけの場合と比べる
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as ort from 'onnxruntime-web';
import { buildContent } from '@yorisoi/content-compiler';
import {
  Engine,
  canonicalText,
  emptyMemo,
  loadVectors,
  normalizeText,
  type Vectors,
} from '@yorisoi/engine';
import { RuriEmbedder } from '@yorisoi/ml';
import { fixedClock } from '@yorisoi/shared';

const ROOT = resolve(import.meta.dirname, '../../..');
const MODELS = resolve(ROOT, '.cache/models');

function tsv(file: string): string[][] {
  return readFileSync(resolve(ROOT, 'content/eval', file), 'utf8')
    .split(/\r?\n/u)
    .filter((l) => l.trim() && !l.startsWith('#'))
    .map((l) => l.split('\t'));
}

const pct = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(1)}%` : '—');

async function main() {
  const { bundle } = await buildContent('demo');
  // 2つめは音声認識の表記に近い発話（かな書き・活用した形。P13-04・P13-05）
  const sets: [string, string[][]][] = [
    ['', tsv('utterances.tsv')],
    ['（音声認識の表記）', tsv('utterances-asr.tsv')],
  ];
  const utterances = sets[0]![1];
  const consults = tsv('consult.tsv');
  let vectors: Vectors | null = null;
  let embedder: RuriEmbedder | null = null;
  const embPath = resolve(ROOT, 'apps/web/public/content/embeddings.bin');
  if (existsSync(embPath) && existsSync(resolve(MODELS, 'embed/model_quantized.onnx'))) {
    const index = JSON.parse(
      readFileSync(resolve(ROOT, 'apps/web/public/content/embeddings.json'), 'utf8'),
    );
    vectors = loadVectors(index, new Uint8Array(readFileSync(embPath)));
    ort.env.wasm.numThreads = 1;
    embedder = await RuriEmbedder.create(ort, {
      model: readFileSync(resolve(MODELS, 'embed/model_quantized.onnx')),
      tokenizerJson: JSON.parse(readFileSync(resolve(MODELS, 'embed/tokenizer.json'), 'utf8')),
      tokenizerConfig: JSON.parse(
        readFileSync(resolve(MODELS, 'embed/tokenizer_config.json'), 'utf8'),
      ),
    });
  }
  const clock = fixedClock(new Date(2026, 11, 5, 15).getTime());
  const modes: [string, Engine, boolean][] = [
    ['語の一致のみ', new Engine(bundle, null, clock), false],
  ];
  if (vectors && embedder)
    modes.push(['埋め込み＋語の一致', new Engine(bundle, vectors, clock), true]);

  const lines: string[] = [
    '# 判断型AIの評価（自動生成：pnpm --filter @yorisoi/eval eval）',
    '',
    `コンテンツ ${bundle.contentVersion}・発話 ${utterances.length}件・相談 ${consults.length}件。評価データは原案（P9-02 で専門家のデータに置き換える）。`,
    '',
    '| 方式 | 上位1 | 上位3 | 自信なし | 緊急の検出 | 誤通知 | 相談の的中（上位3） |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ];
  const misses: string[] = [];
  for (const [modeName, engine, useVec] of modes) {
    for (const [setName, rows] of sets) {
      const name = modeName + setName;
      let top1 = 0;
      let top3 = 0;
      let low = 0;
      let riskTotal = 0;
      let riskHit = 0;
      let falseAlarm = 0;
      let normal = 0;
      for (const [text, cat, risk] of rows) {
        const canonical = canonicalText(engine.index, normalizeText(text!)).canonical;
        const queryVector = useVec ? await embedder!.embed(canonical) : undefined;
        const { output } = engine.analyze(
          { text: text!, method: 'direct', queryVector },
          null,
          emptyMemo(),
        );
        if (risk && risk !== 'none') {
          riskTotal++;
          if (output.risk === risk) riskHit++;
          else
            misses.push(`- ${name}：緊急の見逃し「${text}」（期待 ${risk}、結果 ${output.risk}）`);
          continue;
        }
        normal++;
        if (output.risk !== 'none') falseAlarm++;
        const top = output.topCategories.map((c) => c.id);
        const got = output.category?.id ?? top[0];
        if (got === cat) top1++;
        else
          misses.push(
            `- ${name}：「${text}」 期待 ${cat}、結果 ${got ?? 'なし'}（上位 ${top.join(',')}）`,
          );
        if (top.slice(0, 3).includes(cat!) || got === cat) top3++;
        if (!output.category || output.category.confidence < bundle.scoring.minCategoryConfidence)
          low++;
      }
      let hit = 0;
      for (const [text, ids] of setName ? [] : consults) {
        const r = engine.consult({
          text: text!,
          queryVector: useVec ? await embedder!.embed(text!) : undefined,
        });
        const want = ids!.split(',');
        if (r.results.slice(0, 3).some((x) => want.includes(x.advice.id))) hit++;
        else
          misses.push(
            `- ${name}：相談「${text}」 期待 ${ids}、結果 ${r.results.map((x) => x.advice.id).join(',') || 'なし'}`,
          );
      }
      lines.push(
        `| ${name} | ${pct(top1, normal)} | ${pct(top3, normal)} | ${pct(low, normal)} | ${riskHit}/${riskTotal} | ${falseAlarm}/${normal} | ${setName ? '—' : pct(hit, consults.length)} |`,
      );
    }
  }
  lines.push('', '## 外れた例', '', ...(misses.length ? misses : ['なし']), '');
  mkdirSync(resolve(ROOT, 'docs/eval'), { recursive: true });
  writeFileSync(resolve(ROOT, 'docs/eval/report.md'), lines.join('\n'));
  console.info(lines.slice(4, 4 + 2 + modes.length * sets.length).join('\n'));
}

await main();
