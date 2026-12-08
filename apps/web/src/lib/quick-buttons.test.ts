import { describe, expect, it } from 'vitest';
import { migrateQuickButtons } from './quick-buttons';

const current = [
  { categoryId: 'U01', label: '「家に帰る」' },
  { categoryId: 'U09', label: '「人を探している」' },
];

describe('クイック入力のボタン名の引き継ぎ（P15-01）', () => {
  it('以前の既定の名前「母を探している」を「人を探している」にする', () => {
    const saved = [
      { categoryId: 'U01', label: '「家に帰る」' },
      { categoryId: 'U09', label: '「母を探している」' },
    ];
    expect(migrateQuickButtons(saved, current)).toEqual(current);
  });
  it('自分で付けた名前と、変わりのないボタンはそのまま', () => {
    const saved = [{ categoryId: 'U09', label: '「夫を探している」' }];
    expect(migrateQuickButtons(saved, current)).toBe(saved);
    expect(migrateQuickButtons(current, current)).toBe(current);
  });
});
