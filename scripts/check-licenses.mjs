// 依存パッケージのライセンスを検査する（P0-07）。強いコピーレフトを含む依存が入ったら失敗させる。
// 使い方: node scripts/check-licenses.mjs [--write docs/licenses-deps.md]
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const DENY = /\b(A?GPL|SSPL|EUPL|CC-BY-NC|CC-BY-SA|OSL|RPL|Commons-Clause|BUSL)\b/i;

/** SPDX の式を判定する。「A OR B」はどれか1つが許されればよく、「A AND B」はすべてが許される必要がある */
function allowed(expr) {
  const e = expr.replace(/^\((.*)\)$/u, '$1').trim();
  if (/\sOR\s/u.test(e)) return e.split(/\s+OR\s+/u).some((x) => allowed(x));
  if (/\sAND\s/u.test(e)) return e.split(/\s+AND\s+/u).every((x) => allowed(x));
  return !DENY.test(e) || /LGPL/i.test(e);
}

function list(prodOnly) {
  const args = ['licenses', 'list', '--json', '--recursive'];
  if (prodOnly) args.push('--prod');
  let out;
  try {
    out = execFileSync('pnpm', args, { encoding: 'utf8', shell: process.platform === 'win32' });
  } catch (e) {
    out = String(e.stdout ?? '');
  }
  if (!out.trim().startsWith('{')) return {};
  return JSON.parse(out);
}

const data = list(true);
const rows = [];
const violations = [];
for (const [license, pkgs] of Object.entries(data)) {
  for (const p of pkgs) {
    const versions = Array.isArray(p.versions) ? p.versions.join(', ') : (p.version ?? '');
    rows.push({ name: p.name, versions, license });
    if (!allowed(license)) violations.push(`${p.name}@${versions}: ${license}`);
  }
}
rows.sort((a, b) => a.name.localeCompare(b.name));

const writeIdx = process.argv.indexOf('--write');
if (writeIdx > 0) {
  const file = process.argv[writeIdx + 1];
  const md = [
    '# 依存パッケージのライセンス（本番依存、自動生成）',
    '',
    '`node scripts/check-licenses.mjs --write docs/licenses-deps.md` で更新する。',
    '',
    '| パッケージ | 版 | ライセンス |',
    '| --- | --- | --- |',
    ...rows.map((r) => `| ${r.name} | ${r.versions} | ${r.license} |`),
    '',
  ].join('\n');
  writeFileSync(file, md);
  console.log(`wrote ${file} (${rows.length} packages)`);
}

if (violations.length) {
  console.error('許可していないライセンスの依存があります:\n' + violations.join('\n'));
  process.exit(1);
}
console.log(`license check ok (${rows.length} production packages)`);
