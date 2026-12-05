/**
 * 正規化済みベクトルの保存形式：行ごとの尺度つき int8（int8-rowscale）
 *   [float32 × rows（尺度）][int8 × rows × dim]
 * 値 v は round(v / scale × 127) で保存し、scale = 行の最大絶対値
 */

export function encodeRows(rows: Float32Array[], dim: number): Uint8Array {
  const n = rows.length;
  const buf = new ArrayBuffer(n * 4 + n * dim);
  const scales = new Float32Array(buf, 0, n);
  const q = new Int8Array(buf, n * 4, n * dim);
  rows.forEach((v, r) => {
    let m = 0;
    for (let i = 0; i < dim; i++) m = Math.max(m, Math.abs(v[i] ?? 0));
    const s = m || 1;
    scales[r] = s;
    for (let i = 0; i < dim; i++) q[r * dim + i] = Math.round(((v[i] ?? 0) / s) * 127);
  });
  return new Uint8Array(buf);
}

/** 復元した行列（行ごとに正規化し直す） */
export class VectorMatrix {
  readonly data: Float32Array;
  constructor(
    readonly rows: number,
    readonly dim: number,
    data: Float32Array,
  ) {
    this.data = data;
  }

  static decode(bytes: Uint8Array, rows: number, dim: number): VectorMatrix {
    const copy = bytes.slice();
    const scales = new Float32Array(copy.buffer, 0, rows);
    const q = new Int8Array(copy.buffer, rows * 4, rows * dim);
    const data = new Float32Array(rows * dim);
    for (let r = 0; r < rows; r++) {
      let n = 0;
      for (let i = 0; i < dim; i++) {
        const v = (q[r * dim + i]! / 127) * scales[r]!;
        data[r * dim + i] = v;
        n += v * v;
      }
      const inv = 1 / (Math.sqrt(n) || 1);
      for (let i = 0; i < dim; i++) data[r * dim + i] = data[r * dim + i]! * inv;
    }
    return new VectorMatrix(rows, dim, data);
  }

  /** 行 r とベクトル q の内積 */
  dot(r: number, q: Float32Array): number {
    let s = 0;
    const o = r * this.dim;
    for (let i = 0; i < this.dim; i++) s += this.data[o + i]! * q[i]!;
    return s;
  }

  /** 行 [offset, offset+count) との内積の最大 */
  maxDot(offset: number, count: number, q: Float32Array): number {
    let best = -Infinity;
    for (let r = offset; r < offset + count; r++) best = Math.max(best, this.dot(r, q));
    return best;
  }
}
