// PLAN.md のタスクを完了にする。使い方: node scripts/plan-done.mjs P0-01 P0-02 ... [--note "メモ"]
import { readFileSync, writeFileSync } from 'node:fs';

const file = '.claude/PLAN.md';
const args = process.argv.slice(2);
const noteIdx = args.indexOf('--note');
const note = noteIdx >= 0 ? args[noteIdx + 1] : '';
const ids = args.filter((a, i) => /^P\d+-\d+$/.test(a) && (noteIdx < 0 || i !== noteIdx + 1));
const today = new Date().toISOString().slice(0, 10);
const lines = readFileSync(file, 'utf8').split('\n');
for (const id of ids) {
  const idx = lines.findIndex(
    (l) => l.startsWith('- [ ] ') && (l.includes(`**${id} `) || l.includes(`★ **${id} `)),
  );
  if (idx < 0) {
    console.error(`見つからないか、完了済み: ${id}`);
    continue;
  }
  const suffix = `（完了: ${today}${note ? `、${note}` : ''}）`;
  lines[idx] = lines[idx].replace('- [ ] ', '- [x] ') + suffix;
  console.info(`done ${id}`);
}
writeFileSync(file, lines.join('\n'));
