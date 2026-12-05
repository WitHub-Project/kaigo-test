// アプリのアイコン（PNG）を依存なしで作る。緑の角丸四角に白いハート。
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const r = size * 0.18;
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const i = y * (size * 4 + 1) + 1 + x * 4;
      // 角丸の背景
      const dx = Math.max(r - x, 0, x - (size - 1 - r));
      const dy = Math.max(r - y, 0, y - (size - 1 - r));
      const inBg = dx * dx + dy * dy <= r * r;
      // ハート（陰関数 (x^2+y^2-1)^3 - x^2 y^3 <= 0）
      const u = ((x - size / 2) / (size * 0.3));
      const v = -((y - size * 0.52) / (size * 0.3));
      const heart = Math.pow(u * u + v * v - 1, 3) - u * u * v * v * v <= 0;
      const [cr, cg, cb, ca] = !inBg ? [0, 0, 0, 0] : heart ? [250, 246, 238, 255] : [47, 93, 80, 255];
      raw[i] = cr; raw[i + 1] = cg; raw[i + 2] = cb; raw[i + 3] = ca;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}
const out = process.argv[2] ?? 'apps/web/public/icons';
mkdirSync(out, { recursive: true });
for (const s of [180, 192, 512]) writeFileSync(`${out}/icon-${s}.png`, png(s));
console.log('icons written to', out);
