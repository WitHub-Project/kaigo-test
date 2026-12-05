/**
 * 時間帯（ADR-0005 の既定値。設定で変えられる）
 * 早朝4〜6時、朝6〜10時、昼10〜15時、夕方15〜18時、夜18〜22時、夜間22〜4時
 */
export const TIMES_OF_DAY = ['early', 'morning', 'daytime', 'evening', 'night', 'lateNight'] as const;
export type TimeOfDay = (typeof TIMES_OF_DAY)[number];

export const TIME_OF_DAY_LABEL: Record<TimeOfDay, string> = {
  early: '早朝',
  morning: '朝',
  daytime: '昼',
  evening: '夕方',
  night: '夜',
  lateNight: '夜間',
};

/** 各時間帯の開始時刻（時）。昇順。 */
export type TimeOfDayBoundaries = Record<TimeOfDay, number>;

export const DEFAULT_TIME_OF_DAY_BOUNDARIES: TimeOfDayBoundaries = {
  early: 4,
  morning: 6,
  daytime: 10,
  evening: 15,
  night: 18,
  lateNight: 22,
};

/** 端末の現地時刻から時間帯を求める */
export function timeOfDayOf(
  epochMs: number,
  boundaries: TimeOfDayBoundaries = DEFAULT_TIME_OF_DAY_BOUNDARIES,
): TimeOfDay {
  const d = new Date(epochMs);
  const h = d.getHours() + d.getMinutes() / 60;
  const ordered = [...TIMES_OF_DAY].sort((a, b) => boundaries[a] - boundaries[b]);
  let current: TimeOfDay = ordered[ordered.length - 1] ?? 'lateNight';
  for (const t of ordered) {
    if (h >= boundaries[t]) current = t;
  }
  return current;
}

/** あいさつ（{あいさつ} の差し込みに使う） */
export function greetingOf(t: TimeOfDay): string {
  if (t === 'early' || t === 'morning') return 'おはようございます';
  if (t === 'daytime' || t === 'evening') return 'こんにちは';
  return 'こんばんは';
}
