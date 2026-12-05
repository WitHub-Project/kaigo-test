/**
 * 文の埋め込み：ruri-v3-30m（量子化 ONNX）。平均プーリングの文ベクトルを L2 正規化して返す。
 * 意味の近さ（対称の比較）なので接頭辞は付けない（ruri-v3 の使い方に合わせる）。
 */
import { Tokenizer } from '@huggingface/tokenizers';
import { toBytes, type InferenceSession, type ModelSource, type Ort } from './ort-types';

export interface EmbedderModels {
  model: ModelSource;
  tokenizerJson: unknown;
  tokenizerConfig: unknown;
}

export const EMBED_MAX_TOKENS = 128;

export class RuriEmbedder {
  private session!: InferenceSession;
  private tokenizer!: Tokenizer;
  dim = 256;
  private constructor(private readonly ort: Ort) {}

  static async create(ort: Ort, models: EmbedderModels): Promise<RuriEmbedder> {
    const e = new RuriEmbedder(ort);
    e.tokenizer = new Tokenizer(
      models.tokenizerJson as ConstructorParameters<typeof Tokenizer>[0],
      models.tokenizerConfig as ConstructorParameters<typeof Tokenizer>[1],
    );
    e.session = await ort.InferenceSession.create(toBytes(models.model), {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
    });
    return e;
  }

  tokenize(text: string): number[] {
    const ids = this.tokenizer.encode(text).ids;
    if (ids.length <= EMBED_MAX_TOKENS) return ids;
    // 長すぎるときは末尾の </s> を残して切る
    return [...ids.slice(0, EMBED_MAX_TOKENS - 1), ids[ids.length - 1]!];
  }

  async embed(text: string): Promise<Float32Array> {
    const ids = this.tokenize(text);
    const n = ids.length;
    const out = await this.session.run({
      input_ids: new this.ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, n]),
      attention_mask: new this.ort.Tensor('int64', new BigInt64Array(n).fill(1n), [1, n]),
    });
    const v = new Float32Array(out.sentence_embedding!.data as Float32Array);
    this.dim = v.length;
    return normalize(v);
  }

  release(): void {
    void this.session?.release();
  }
}

export function normalize(v: Float32Array): Float32Array {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i]! * v[i]!;
  const n = Math.sqrt(s) || 1;
  for (let i = 0; i < v.length; i++) v[i] = v[i]! / n;
  return v;
}

/** 正規化済みのベクトルどうしの内積（＝コサイン類似度） */
export function dot(a: Float32Array, b: Float32Array, bOffset = 0): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[bOffset + i]!;
  return s;
}
