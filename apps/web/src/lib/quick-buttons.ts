/**
 * クイック入力のボタン名の引き継ぎ（P15-01）。設定に保存された以前の既定の名前を、今のコンテンツの名前に置き換える。
 * 介護者が自分で付けた名前（以前の既定にないもの）は変えない
 */
import { FORMER_QUICK_LABELS } from '../messages/quick-labels';

export interface QuickButton {
  categoryId: string;
  label: string;
}

export function migrateQuickButtons(saved: QuickButton[], current: readonly QuickButton[]): QuickButton[] {
  let changed = false;
  const out = saved.map((b) => {
    const now = current.find((c) => c.categoryId === b.categoryId);
    if (now && now.label !== b.label && FORMER_QUICK_LABELS[b.categoryId]?.includes(b.label)) {
      changed = true;
      return { ...b, label: now.label };
    }
    return b;
  });
  return changed ? out : saved;
}
