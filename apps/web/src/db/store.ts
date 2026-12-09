/**
 * 患者ごとに分けたデータの入口（P3-05）。患者のデータを扱う問い合わせは、すべて patientId を必須にする
 */
import { AuditLog } from './audit';
import { YorisoiDB } from './schema';
import { SealedStore } from './sealed-store';
import type {
  AdviceLogRec,
  AuditRec,
  CarePointRec,
  ConsultLogRec,
  FacilityNoteRec,
  NoMatchRec,
  Patient,
  PatientTemplateRec,
  SelectionRec,
  SessionRec,
  Settings,
  TemplateStatRec,
  UtteranceRec,
} from './types';
import { Vault, type VaultOptions } from './vault';

export const DAY = 24 * 60 * 60 * 1000;
/** 無料プランで「有効」にできる患者の数（課金は今回作らない：ADR-0006） */
export const FREE_PATIENT_LIMIT = 3;

export const DEFAULT_SETTINGS: Settings = {
  id: 'device',
  talkMode: 'hold',
  assistMode: 'hold',
  endSilenceMs: 800,
  retentionDays: 90,
  autoLockMinutes: 5,
  quickButtons: [],
  theme: 'system',
  onboardingDone: false,
};

export class PatientLimitError extends Error {
  constructor() {
    super(`「有効」にできる患者は${FREE_PATIENT_LIMIT}名までです。ほかの方を「閲覧のみ」か「アーカイブ」にしてください`);
    this.name = 'PatientLimitError';
  }
}

export class DataStore {
  readonly vault: Vault;
  readonly patients: SealedStore<Patient>;
  readonly carePoints: SealedStore<CarePointRec>;
  readonly patientTemplates: SealedStore<PatientTemplateRec>;
  readonly templateStats: SealedStore<TemplateStatRec>;
  readonly sessions: SealedStore<SessionRec>;
  readonly utterances: SealedStore<UtteranceRec>;
  readonly selections: SealedStore<SelectionRec>;
  readonly adviceLogs: SealedStore<AdviceLogRec>;
  readonly consultLogs: SealedStore<ConsultLogRec>;
  readonly noMatch: SealedStore<NoMatchRec>;
  readonly facilityNotes: SealedStore<FacilityNoteRec>;
  readonly settingsStore: SealedStore<Settings>;
  readonly audit: AuditLog;

  constructor(
    readonly db: YorisoiDB = new YorisoiDB(),
    opts: VaultOptions = {},
  ) {
    this.vault = new Vault(db, opts);
    const k = this.vault;
    this.patients = new SealedStore('patients', db.patients, k);
    this.carePoints = new SealedStore('carePoints', db.carePoints, k);
    this.patientTemplates = new SealedStore('patientTemplates', db.patientTemplates, k);
    this.templateStats = new SealedStore('templateStats', db.templateStats, k);
    this.sessions = new SealedStore('sessions', db.sessions, k);
    this.utterances = new SealedStore('utterances', db.utterances, k);
    this.selections = new SealedStore('selections', db.selections, k);
    this.adviceLogs = new SealedStore('adviceLogs', db.adviceLogs, k);
    this.consultLogs = new SealedStore('consultLogs', db.consultLogs, k);
    this.noMatch = new SealedStore('noMatch', db.noMatch, k);
    this.facilityNotes = new SealedStore('facilityNotes', db.facilityNotes, k);
    this.settingsStore = new SealedStore('settings', db.settings, k);
    this.audit = new AuditLog(new SealedStore<AuditRec>('audit', db.audit, k), opts.now);
  }

  /**
   * この端末の記録をすべて消す（P16-02：管理者がPINを忘れたときの再登録）。
   * PIN がないと暗号を解けないので、端末の鍵・利用者・記録を消して初回の状態に戻す。
   * AIモデル（Cache Storage）は記録ではないので残す
   */
  async eraseAll(): Promise<void> {
    this.vault.lock();
    await this.db.transaction('rw', this.db.tables, async () => {
      for (const t of this.db.tables) await t.clear();
    });
  }

  async settings(): Promise<Settings> {
    return { ...DEFAULT_SETTINGS, ...((await this.settingsStore.get('device')) ?? {}) };
  }

  async saveSettings(patch: Partial<Settings>): Promise<Settings> {
    const next = { ...(await this.settings()), ...patch, id: 'device' as const };
    await this.settingsStore.put(next);
    return next;
  }

  async activePatientCount(): Promise<number> {
    return (await this.patients.rawWhere('status', 'active')).length;
  }

  /** 患者を保存する。「有効」の人数が上限を超える変更は止める */
  async savePatient(p: Patient): Promise<void> {
    if (p.status === 'active') {
      const prev = await this.patients.get(p.id);
      if (prev?.status !== 'active' && (await this.activePatientCount()) >= FREE_PATIENT_LIMIT) {
        throw new PatientLimitError();
      }
    }
    await this.patients.put(p);
  }

  /** 患者を完全に削除する（削除できない記録があれば、その記録だけ残す） */
  async deletePatient(patientId: string): Promise<{ keptLocked: number }> {
    const scope = this.forPatient(patientId);
    let kept = 0;
    const sessions = await scope.sessions();
    for (const s of sessions) {
      if (s.locked) {
        kept++;
        continue;
      }
      await this.sessions.delete(s.id);
    }
    for (const u of await this.utterances.rawWhere('patientId', patientId)) {
      if (u.locked === 1) continue;
      await this.utterances.delete(u.id);
    }
    for (const store of [this.carePoints, this.patientTemplates, this.templateStats, this.selections, this.adviceLogs] as SealedStore<{ id: string }>[]) {
      const rows = await store.rawWhere('patientId', patientId);
      await store.bulkDelete(rows.map((r) => r.id));
    }
    if (kept === 0) await this.patients.delete(patientId);
    else {
      const p = await this.patients.get(patientId);
      if (p) await this.patients.put({ ...p, status: 'archived', callName: '（削除済み）', note: undefined });
    }
    return { keptLocked: kept };
  }

  forPatient(patientId: string) {
    if (!patientId) throw new Error('patientId が必要です');
    return {
      patientId,
      carePoints: () => this.carePoints.where('patientId', patientId),
      templates: () => this.patientTemplates.where('patientId', patientId),
      stats: () => this.templateStats.where('patientId', patientId),
      sessions: () => this.sessions.where('patientId', patientId),
      utterances: () => this.utterances.where('patientId', patientId),
      selections: () => this.selections.where('patientId', patientId),
      adviceLogs: () => this.adviceLogs.where('patientId', patientId),
      consultLogs: () => this.consultLogs.where('patientId', patientId),
      statId: (templateId: string) => `${patientId}:${templateId}`,
    };
  }

  /**
   * 保存期間（P3-08）：文字起こし（発話・相談の本文）を期間で消す。削除できない記録は残す。
   * 対話の要点に残した「本人の言葉」も消す
   */
  async applyRetention(days: number, now: number): Promise<{ utterances: number; consultLogs: number; sessions: number }> {
    const cutoff = now - days * DAY;
    const oldU = (await this.utterances.rawBelow('at', cutoff)).filter((r) => r.locked !== 1);
    await this.utterances.bulkDelete(oldU.map((r) => r.id));
    const oldC = await this.consultLogs.rawBelow('at', cutoff);
    await this.consultLogs.bulkDelete(oldC.map((r) => r.id));
    let scrubbed = 0;
    for (const row of await this.db.sessions.where('startedAt').below(cutoff).toArray()) {
      const s = await this.sessions.open(row);
      if (s.locked || s.summary.keywords.length === 0) continue;
      await this.sessions.put({ ...s, summary: { ...s.summary, keywords: [] } });
      scrubbed++;
    }
    return { utterances: oldU.length, consultLogs: oldC.length, sessions: scrubbed };
  }
}
