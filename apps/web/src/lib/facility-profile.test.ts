import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../db/store';
import { buildProfile, parseProfile, ProfileError } from './facility-profile';

const settings = { ...DEFAULT_SETTINGS, micDeviceId: 'mic-1', quietLevel: 0.02, lastBackupAt: 5, endSilenceMs: 1000, quickButtons: [{ categoryId: 'U01', label: '家に帰る' }] };

describe('施設ごとの設定', () => {
  it('端末に固有の値と記録を入れずに書き出し、読み戻せる', () => {
    const p = buildProfile(settings, [
      { id: 'general', text: '夜間の連絡先は内線200', updatedBy: 'u1', updatedAt: 1 },
      { id: 'case:C01', text: '玄関は職員が付き添う', updatedBy: 'u1', updatedAt: 1 },
      { id: 'case:C02', text: '  ', updatedBy: 'u1', updatedAt: 1 },
    ]);
    const json = JSON.stringify(p);
    expect(json).not.toMatch(/mic-1|quietLevel|lastBackupAt|onboardingDone|updatedBy|u1/u);
    expect(p.notes.map((n) => n.id)).toEqual(['case:C01', 'general']);
    expect(parseProfile(json)).toEqual(p);
  });

  it('ほかのファイル・余計な項目・範囲外の値は読み込まない', () => {
    const ok = buildProfile(settings, []);
    expect(() => parseProfile('not json')).toThrow(ProfileError);
    expect(() => parseProfile(JSON.stringify({ ...ok, kind: 'other' }))).toThrow(ProfileError);
    expect(() => parseProfile(JSON.stringify({ ...ok, settings: { ...ok.settings, micDeviceId: 'x' } }))).toThrow(ProfileError);
    expect(() => parseProfile(JSON.stringify({ ...ok, settings: { ...ok.settings, retentionDays: 0 } }))).toThrow(ProfileError);
    expect(() => parseProfile(JSON.stringify({ ...ok, notes: [{ id: 'patient:1', text: 'x' }] }))).toThrow(ProfileError);
  });
});
