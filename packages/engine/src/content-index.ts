/**
 * 配信コンテンツと埋め込みを、判断で引きやすい形にまとめる（起動時に1回）
 */
import type { CaseAdvice, ContentBundle, EmbeddingIndex, Template } from '@yorisoi/content-schema';
import { VectorMatrix } from '@yorisoi/shared';
import { fold } from './text';

export interface Vectors {
  matrix: VectorMatrix;
  entries: Map<string, { offset: number; count: number }>;
}

export function loadVectors(index: Pick<EmbeddingIndex, 'rows' | 'dim' | 'entries'>, bytes: Uint8Array): Vectors {
  const matrix = VectorMatrix.decode(bytes, index.rows, index.dim);
  const entries = new Map(index.entries.map((e) => [`${e.kind}:${e.id}`, { offset: e.offset, count: e.count }]));
  return { matrix, entries };
}

/**
 * 「〜い」で終わる語の活用した形（P13-05）：「痛い」→「痛く（て）」「痛かった」、「痛」→「痛む」「痛み」「痛ん（で）」。
 * 音声では「足が痛くて歩けない」のように活用した形で言うことが多く、辞書の形だけでは見逃す。
 * 「〜く」の形は「痛くない」のような打ち消しを除く（negatable）。例外の言い回しも同じように活用させる
 */
function inflections(folded: string): { form: string; negatable: boolean; apply: (p: string) => string }[] {
  if (folded.length < 2 || !folded.endsWith('い') || folded.endsWith('ない')) return [];
  const stem = folded.slice(0, -1);
  const swap = (suffix: string) => (p: string) => (p.endsWith('い') ? p.slice(0, -1) + suffix : p);
  const out = [
    { form: `${stem}く`, negatable: true, apply: swap('く') },
    { form: `${stem}かった`, negatable: false, apply: swap('かった') },
  ];
  if (stem.endsWith('痛')) {
    for (const t of ['む', 'み', 'ん']) out.push({ form: stem + t, negatable: false, apply: swap(t) });
  }
  return out;
}

export class ContentIndex {
  readonly templatesById = new Map<string, Template>();
  readonly templatesByCategory = new Map<string, Template[]>();
  readonly advicesById = new Map<string, CaseAdvice>();
  /** 発話の言いかえ辞書（長い語から） */
  readonly utteranceDict: { input: string; folded: string; normalized: string; categoryId: string }[];
  /** 安全の辞書（ひらがなにそろえたもの） */
  readonly safetyWords: { kind: string; word: string; folded: string; exceptions: string[]; negatable?: boolean }[];
  readonly emotionWords: { emotionId: string; folded: string }[];

  constructor(
    readonly content: ContentBundle,
    readonly vectors: Vectors | null = null,
  ) {
    for (const t of content.templates) {
      this.templatesById.set(t.id, t);
      for (const c of t.categoryIds) {
        const list = this.templatesByCategory.get(c) ?? [];
        list.push(t);
        this.templatesByCategory.set(c, list);
      }
    }
    for (const a of content.advices) this.advicesById.set(a.id, a);
    this.utteranceDict = content.utteranceDict
      .map((d) => ({ input: d.input, folded: fold(d.input), normalized: d.normalized, categoryId: d.categoryId }))
      .sort((a, b) => b.folded.length - a.folded.length || (a.input < b.input ? -1 : 1));
    const exceptions = new Map(content.safety.exceptions.map((e) => [e.word, e.phrases.map(fold)]));
    this.safetyWords = content.safety.utterance.flatMap((g) =>
      g.words.flatMap((w) => {
        const folded = fold(w);
        const ex = exceptions.get(w) ?? [];
        return [{ kind: g.kind, word: w, folded, exceptions: ex }, ...inflections(folded).map((f) => ({ kind: g.kind, word: w, folded: f.form, exceptions: ex.map(f.apply), negatable: f.negatable }))];
      }),
    );
    this.emotionWords = [
      ...content.emotions.flatMap((e) => e.wordSigns.map((w) => ({ emotionId: e.id, folded: fold(w) }))),
      ...content.rephrase.emotionWords.map((w) => ({ emotionId: w.emotionId, folded: fold(w.word) })),
    ].filter((w) => w.folded.length >= 2);
  }

  /** 種類・ID の行と、ベクトル q との内積の最大（なければ null） */
  vectorSim(kind: string, id: string, q: Float32Array | undefined): number | null {
    if (!q || !this.vectors) return null;
    const e = this.vectors.entries.get(`${kind}:${id}`);
    if (!e || q.length !== this.vectors.matrix.dim) return null;
    return this.vectors.matrix.maxDot(e.offset, e.count, q);
  }

  categoryLabel(id: string): string {
    return this.content.categories.find((c) => c.id === id)?.displayName ?? id;
  }
}
