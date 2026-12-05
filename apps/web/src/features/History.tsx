import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { OUTCOME_LABEL, RISK_LABEL } from '@yorisoi/shared';
import { store } from '../app/services';
import { useApp } from '../app/state';
import { fmtDateTime, fmtTime, useLoad } from '../lib/hooks';
import { can } from '../lib/permissions';
import { Banner, Button, Card, Empty, Page } from '../ui/kit';
import { categoryName } from './support/parts';
import { historyText as M } from '../messages/screens/history';
import { fmt } from '../messages/ja';

/** 履歴（F-07）：選択中の患者の対話の記録。閲覧は監査ログに残す */
export function History() {
  const { user, patientId, content } = useApp();
  const { data, reload } = useLoad(async () => {
    if (!patientId) return null;
    const [patient, sessions] = await Promise.all([store.patients.get(patientId), store.forPatient(patientId).sessions()]);
    return { patient, sessions: sessions.sort((a, b) => b.startedAt - a.startedAt) };
  }, [patientId]);
  useEffect(() => {
    if (user && patientId) void store.audit.append(user.id, 'view-history', patientId);
  }, [user, patientId]);
  if (!patientId) return <Page title={M.t01 /* 履歴 */}><Empty>{M.t02 /* 患者を選んでください */}</Empty></Page>;
  if (!can(user, 'history', patientId)) return <Page title={M.t01 /* 履歴 */}><Banner tone="alert">{M.t03 /* この方の履歴は見られません */}</Banner></Page>;
  if (!data || !content) return <Page title={M.t01 /* 履歴 */}>{M.t04 /* 読み込んでいます… */}</Page>;
  const c = content.bundle;
  return (
    <Page title={fmt(M.t05 /* {0}さんの履歴 */, data.patient?.callName ?? '')}>
      {data.sessions.length === 0 ? (
        <Empty>{M.t06 /* まだ記録がありません */}</Empty>
      ) : (
        <ul className="space-y-2">
          {data.sessions.map((s) => {
            const cats = Object.entries(s.summary.categories)
              .filter(([, n]) => n > 0)
              .sort((a, b) => b[1] - a[1]);
            return (
              <li key={s.id}>
                <Card className="flex flex-wrap items-center gap-2">
                  <Link to={`/history/${s.id}`} className="min-w-48 flex-1">
                    <span className="font-bold">{fmtDateTime(s.startedAt)}</span>
                    {s.endedAt && <span className="text-sm">〜{fmtTime(s.endedAt)}</span>}
                    <span className="block text-sm">{cats.map(([id, n]) => `${categoryName(c, id)}${n > 1 ? `×${n}` : ''}`).join('、') || M.t07 /* （訴えの記録なし） */}</span>
                  </Link>
                  {s.outcome && <span className="rounded-full bg-brand-soft px-3 py-1 text-sm dark:bg-white/10">{OUTCOME_LABEL[s.outcome]}</span>}
                  {s.risks.length > 0 && <span className="rounded-full bg-red-100 px-3 py-1 text-sm text-red-900">⚠ {[...new Set(s.risks.map((r) => RISK_LABEL[r.risk]))].join('・')}</span>}
                  {s.locked && <span className="text-xs">{M.t08 /* 🔒 削除不可 */}</span>}
                  {!s.locked && can(user, 'patient-manage') && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        if (!window.confirm(M.t09 /* この対話の記録を削除します。よろしいですか？ */)) return;
                        const us = await store.utterances.rawWhere('sessionId', s.id);
                        await store.utterances.bulkDelete(us.map((u) => u.id));
                        const ss = await store.selections.rawWhere('sessionId', s.id);
                        await store.selections.bulkDelete(ss.map((x) => x.id));
                        await store.sessions.delete(s.id);
                        await store.audit.append(user!.id, 'delete', s.id, 'session');
                        reload();
                      }}
                    >
                      {M.t10 /* 削除 */}</Button>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </Page>
  );
}

export function SessionDetail() {
  const { id = '' } = useParams();
  const { content, user } = useApp();
  const [showText, setShowText] = useState(true);
  const { data } = useLoad(async () => {
    const s = await store.sessions.get(id);
    if (!s) return null;
    const [utterances, selections] = await Promise.all([store.utterances.where('sessionId', id), store.selections.where('sessionId', id)]);
    return { s, utterances: utterances.sort((a, b) => a.at - b.at), selections };
  }, [id]);
  if (!data || !content) return <Page title={M.t11 /* 対話の記録 */}>{M.t04 /* 読み込んでいます… */}</Page>;
  if (!can(user, 'history', data.s.patientId)) return <Page title={M.t11 /* 対話の記録 */}><Banner tone="alert">{M.t12 /* 見る権限がありません */}</Banner></Page>;
  const c = content.bundle;
  const tpl = (tid: string) => c.templates.find((x) => x.id === tid)?.textPlain ?? (tid.startsWith('P-') ? M.t13 /* （この方のための声かけ） */ : tid);
  return (
    <Page title={fmt(M.t14 /* 対話の記録 {0} */, fmtDateTime(data.s.startedAt))}>
      <Card className="space-y-1 text-sm">
        <p>{M.t15 /* 評価： */}{data.s.outcome ? OUTCOME_LABEL[data.s.outcome] : M.t16 /* （未評価） */}</p>
        {data.s.summary.keywords.length > 0 && <p>{M.t17 /* キーワード： */}{data.s.summary.keywords.join('、')}</p>}
        {data.s.risks.map((r, i) => (
          <p key={i} className="text-alert">
            ⚠ {fmtTime(r.at)} {RISK_LABEL[r.risk]}
            {r.resolution ? `（${r.resolution === 'handled' ? M.t18 /* 対応した */ : M.t19 /* 問題なし */}）` : ''}
          </p>
        ))}
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={showText} onChange={(e) => setShowText(e.target.checked)} /> {M.t20 /* 発話の文字を表示する */}</label>
      </Card>
      <ol className="space-y-2">
        {data.utterances.map((u) => {
          const sel = data.selections.find((x) => x.utteranceId === u.id);
          return (
            <li key={u.id}>
              <Card>
                <p className="text-xs text-ink/75 dark:text-white/75">
                  {fmtTime(u.at)}・{u.speaker === 'caregiver' ? M.t21 /* 介護者 */ : u.method === 'quick' ? M.t22 /* クイック入力 */ : u.method === 'assist' ? M.t23 /* 復唱 */ : M.t24 /* 本人 */}
                  {u.categoryId && `・${categoryName(c, u.categoryId)}`}
                  {u.emotionId && `・${c.emotions.find((e) => e.id === u.emotionId)?.displayName ?? ''}`}
                </p>
                {showText && <p>「{u.text || '—'}」</p>}
                {sel && (
                  <ul className="mt-1 text-sm">
                    {sel.shown.map((x) => (
                      <li key={x.templateId} className={sel.usedTemplateId === x.templateId ? 'font-bold' : 'text-ink/75 dark:text-white/75'}>
                        {sel.usedTemplateId === x.templateId ? '✓ ' : '・'}
                        {tpl(x.templateId)}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </li>
          );
        })}
      </ol>
    </Page>
  );
}
