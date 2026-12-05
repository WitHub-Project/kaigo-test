/** 使い方：pnpm --filter @yorisoi/eval tune <yorisoi-tuning.jsonl …> （結果は標準出力） */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ContentBundleSchema } from '@yorisoi/content-schema';
import { parseJsonl, reportMarkdown, tune } from './tune';

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error('調整用の記録（.jsonl）を指定してください');
  process.exit(1);
}
const ROOT = resolve(import.meta.dirname, '../../..');
const bundle = ContentBundleSchema.parse(JSON.parse(readFileSync(resolve(ROOT, 'content/build/content.json'), 'utf8')));
const records = files.flatMap((f) => parseJsonl(readFileSync(resolve(process.cwd(), f), 'utf8')));
const report = tune(records, bundle.scoring.weights);
process.stdout.write(reportMarkdown(report, bundle.scoring.minCategoryConfidence));
