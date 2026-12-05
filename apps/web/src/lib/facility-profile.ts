/**
 * 施設ごとの設定（P10-04）：施設の端末どうしで同じ設定にするためのファイル。
 * 端末の設定（話の区切り・保存期間・自動ロック・クイック入力など）と施設のメモだけを入れ、
 * 患者・利用者・記録は入れない。マイク・音量の基準など端末に固有の値も入れない
 */
import { z } from 'zod';
import type { FacilityNoteRec, Settings } from '../db/types';

export const PROFILE_KIND = 'yorisoi-facility-profile';

const NoteId = z.string().regex(/^(general|case:[A-Z0-9-]{1,16})$/u);

export const FacilityProfileSchema = z.object({
  kind: z.literal(PROFILE_KIND),
  v: z.literal(1),
  settings: z
    .object({
      talkMode: z.enum(['hold', 'toggle']),
      assistMode: z.enum(['hold', 'toggle']),
      endSilenceMs: z.number().int().min(300).max(3000),
      retentionDays: z.number().int().min(1).max(3650),
      autoLockMinutes: z.number().int().min(1).max(120),
      quickButtons: z.array(z.object({ categoryId: z.string().max(16), label: z.string().max(40) })).max(24),
      theme: z.enum(['system', 'light', 'dark']),
    })
    .strict(),
  notes: z.array(z.object({ id: NoteId, text: z.string().max(4000) }).strict()).max(500),
});

export type FacilityProfile = z.infer<typeof FacilityProfileSchema>;

export function buildProfile(settings: Settings, notes: FacilityNoteRec[]): FacilityProfile {
  const { talkMode, assistMode, endSilenceMs, retentionDays, autoLockMinutes, quickButtons, theme } = settings;
  return {
    kind: PROFILE_KIND,
    v: 1,
    settings: { talkMode, assistMode, endSilenceMs, retentionDays, autoLockMinutes, quickButtons, theme },
    notes: notes
      .filter((n) => NoteId.safeParse(n.id).success && n.text.trim())
      .sort((a, b) => (a.id < b.id ? -1 : 1))
      .map((n) => ({ id: n.id, text: n.text })),
  };
}

export class ProfileError extends Error {}

export function parseProfile(text: string): FacilityProfile {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ProfileError('json');
  }
  const r = FacilityProfileSchema.safeParse(json);
  if (!r.success) throw new ProfileError('schema');
  return r.data;
}
