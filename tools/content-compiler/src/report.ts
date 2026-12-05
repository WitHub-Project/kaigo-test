import type { ContentBundle } from '@yorisoi/content-schema';
import { RESPONSE_TYPES, RESPONSE_TYPE_LABEL } from '@yorisoi/shared';
import type { IssueLog } from './parse';

const esc = (s: string) => s.replace(/\|/g, '\\|');

/** 監修に回す指摘一覧（P2-05） */
export function reviewReport(b: ContentBundle, log: IssueLog): string {
  const lines = [
    '# コンテンツの検査結果（自動生成）',
    '',
    `- 版：\`${b.contentVersion}\`（${b.channel === 'demo' ? 'デモ版・原案を含む' : '本番'}）`,
    `- 定型文 ${b.templates.length} 件、ケース別アドバイス ${b.advices.length} 件`,
    '- `pnpm content:build` で更新される。監修の際の確認リストとして使う',
    '',
    '## 誤り・注意',
    '',
    '| 重さ | 場所 | 内容 |',
    '| --- | --- | --- |',
    ...log.issues.map((i) => `| ${i.severity === 'error' ? '誤り' : '注意'} | ${esc(i.where)} | ${esc(i.message)} |`),
    '',
    '## 一覧から本文を変えた定型文（監修で確認）',
    '',
    '| ID | 本文 | 差し込みなしの文 | 言い方の指示 |',
    '| --- | --- | --- | --- |',
    ...b.templates
      .filter((t) => t.editedFromSource)
      .map((t) => `| ${t.id} | ${esc(t.text)} | ${esc(t.textPlain)} | ${esc(t.deliveryNote ?? '')} |`),
    '',
    '## 原案のまま（監修が必要な項目）',
    '',
    `- 想定発話：${b.templates.filter((t) => t.expectedUtterancesDraft).length} 文（\`content/source/expected-utterances.draft.json\`）`,
    `- 関連する声かけ例・時間帯の手がかり：${b.advices.filter((a) => a.draftFields.length).length} 件のアドバイス（自動で付けた原案）`,
    `- 監修者・承認日が未記入：定型文 ${b.templates.filter((t) => !t.review.approvedAt).length} 件、アドバイス ${b.advices.filter((a) => !a.review.approvedAt).length} 件`,
    '',
  ];
  return lines.join('\n');
}

/** カテゴリ×感情×類型のカバレッジ（P2-15） */
export function coverageReport(b: ContentBundle): string {
  const head = ['カテゴリ', ...RESPONSE_TYPES.map((t) => RESPONSE_TYPE_LABEL[t]), '合計', 'アドバイス', '主な感情で文がないもの'];
  const rows = b.categories.map((c) => {
    const ts = b.templates.filter((t) => t.categoryIds.includes(c.id));
    const byType = RESPONSE_TYPES.map((type) => ts.filter((t) => t.type === type).length);
    const advices = b.advices.filter((a) => a.categoryIds.includes(c.id)).length;
    const missingEmotions = c.emotionIds.filter(
      (e) => !ts.some((t) => t.emotionIds.length === 0 || t.emotionIds.includes(e)),
    );
    return [
      `${c.id} ${c.name}`,
      ...byType.map(String),
      String(ts.length),
      String(advices),
      missingEmotions.join(', ') || '—',
    ];
  });
  const total = b.templates.length;
  return [
    '# カバレッジ（自動生成）',
    '',
    `- 定型文 ${total} / 目標 約2,000（${((total / 2000) * 100).toFixed(1)}%）`,
    `- ケース別アドバイス ${b.advices.length} / 目標 150〜250`,
    `- 承認済みの定型文 ${b.templates.filter((t) => t.review.approvedAt).length} 件`,
    '',
    `| ${head.join(' | ')} |`,
    `| ${head.map(() => '---').join(' | ')} |`,
    ...rows.map((r) => `| ${r.map(esc).join(' | ')} |`),
    '',
  ].join('\n');
}
