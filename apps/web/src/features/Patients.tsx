import { useState } from 'react';
import { useNavigate } from 'react-router';
import { newId, store } from '../app/services';
import { useApp } from '../app/state';
import { FREE_PATIENT_LIMIT, PatientLimitError } from '../db/store';
import type { Patient, PatientStatus } from '../db/types';
import { fmtDateTime, useLoad } from '../lib/hooks';
import { can, visiblePatients } from '../lib/permissions';
import { Banner, Button, Card, Empty, Field, Modal, Page, Toggle } from '../ui/kit';
import { patientsText as M } from '../messages/screens/patients';
import { fmt } from '../messages/ja';

export const STATUS_LABEL: Record<PatientStatus, string> = { active: M.t01 /* 有効 */, readonly: M.t02 /* 閲覧のみ */, archived: M.t03 /* アーカイブ */ };

export function Patients() {
  const nav = useNavigate();
  const { user, patientId, setPatient } = useApp();
  const { data, reload } = useLoad(() => store.patients.all(), []);
  const [adding, setAdding] = useState(false);
  const all = visiblePatients(user, data ?? []);
  const active = all.filter((p) => p.status === 'active').length;
  const recent = [...all].filter((p) => p.status !== 'archived' && p.lastSeenAt > 0).sort((a, b) => b.lastSeenAt - a.lastSeenAt).slice(0, 3);
  const choose = (p: Patient) => {
    setPatient(p.id);
    nav('/');
  };
  const row = (p: Patient) => (
    <li key={p.id} className="flex items-center gap-2 py-2">
      <button type="button" className="min-h-12 flex-1 rounded-xl px-2 text-left hover:bg-brand-soft/50 dark:hover:bg-white/10" onClick={() => choose(p)}>
        <span className="text-lg font-bold">{p.callName}{M.t04 /* さん */}</span>
        {p.id === patientId && <span className="ml-2 rounded bg-brand px-2 text-xs text-white">{M.t05 /* 選択中 */}</span>}
        <span className="ml-2 text-xs text-ink/75 dark:text-white/75">
          {STATUS_LABEL[p.status]}
          {p.facilityRef ? `・${p.facilityRef}` : ''}
          {p.lastSeenAt ? fmt(M.t06 /* ・最終 {0} */, fmtDateTime(p.lastSeenAt)) : ''}
        </span>
      </button>
      <Button size="sm" variant="ghost" onClick={() => nav(`/patients/${p.id}`)}>
        {M.t07 /* プロフィール */}</Button>
    </li>
  );
  return (
    <Page
      title={M.t08 /* 患者の選択 */}
      right={
        can(user, 'patient-manage') && (
          <Button size="sm" variant="primary" onClick={() => setAdding(true)}>
            {M.t09 /* ＋ 登録 */}</Button>
        )
      }
    >
      <Card>
        <p className="text-sm">
          {M.t10 /* 登録数（有効） */}<strong className="text-lg">{active}</strong>／{FREE_PATIENT_LIMIT}{M.t11 /* 名 */}<span className="ml-2 text-xs text-ink/75 dark:text-white/75">{M.t12 /* （無料プラン。「閲覧のみ」「アーカイブ」は数えま… */}</span>
        </p>
      </Card>
      {recent.length > 0 && (
        <Card>
          <h2 className="font-bold">{M.t13 /* 最近対応した方 */}</h2>
          <ul className="divide-y divide-black/5 dark:divide-white/10">{recent.map(row)}</ul>
        </Card>
      )}
      {(['active', 'readonly', 'archived'] as const).map((st) => {
        const list = all.filter((p) => p.status === st);
        if (!list.length && st !== 'active') return null;
        return (
          <Card key={st}>
            <h2 className="font-bold">{STATUS_LABEL[st]}</h2>
            {list.length ? <ul className="divide-y divide-black/5 dark:divide-white/10">{list.map(row)}</ul> : <Empty>{M.t14 /* まだ登録がありません */}</Empty>}
          </Card>
        );
      })}
      <AddPatient open={adding} onClose={() => setAdding(false)} onSaved={(p) => (reload(), setAdding(false), choose(p))} activeCount={active} />
    </Page>
  );
}

function AddPatient({ open, onClose, onSaved, activeCount }: { open: boolean; onClose: () => void; onSaved: (p: Patient) => void; activeCount: number }) {
  const { user } = useApp();
  const [callName, setCallName] = useState('');
  const [facilityRef, setFacilityRef] = useState('');
  const [consent, setConsent] = useState(false);
  const [consentBy, setConsentBy] = useState<string>(M.t15 /* 本人 */);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    const now = Date.now();
    const p: Patient = {
      id: newId(),
      callName: callName.trim(),
      facilityRef: facilityRef.trim() || undefined,
      defaultInputMethod: 'direct',
      flags: [],
      consent: { obtained: consent, scope: M.t16 /* 声かけの候補の表示と、対話の記録 */, by: consentBy, at: consent ? now : undefined },
      status: activeCount < FREE_PATIENT_LIMIT ? 'active' : 'readonly',
      lastSeenAt: 0,
      createdAt: now,
    };
    try {
      await store.savePatient(p);
      await store.audit.append(user!.id, 'patient-add', p.id);
      onSaved(p);
    } catch (e) {
      setError(e instanceof PatientLimitError ? e.message : String(e));
    }
  }
  return (
    <Modal open={open} onClose={onClose} title={M.t17 /* 患者の登録 */}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label={M.t18 /* 呼ばれたい名前（必須） */} hint={M.t19 /* 氏名は登録しません。「花子」「田中」など、ふだん… */} value={callName} onChange={(e) => setCallName(e.target.value)} required />
        <Field label={M.t20 /* 施設の管理番号（任意） */} value={facilityRef} onChange={(e) => setFacilityRef(e.target.value)} />
        <Toggle label={M.t21 /* 本人（難しい場合は家族・代理人）の同意を得ました */} checked={consent} onChange={setConsent} />
        {consent && <Field label={M.t22 /* 同意した方 */} value={consentBy} onChange={(e) => setConsentBy(e.target.value)} />}
        {activeCount >= FREE_PATIENT_LIMIT && <Banner tone="warn">{M.t23 /* 「有効」は */}{FREE_PATIENT_LIMIT}{M.t24 /* 名までのため、「閲覧のみ」で登録します。 */}</Banner>}
        {error && <Banner tone="alert">{error}</Banner>}
        <Button type="submit" variant="primary" className="w-full" disabled={!callName.trim() || !consent}>
          {M.t25 /* 登録する */}</Button>
      </form>
    </Modal>
  );
}
