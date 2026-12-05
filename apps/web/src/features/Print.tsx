import { useEffect } from 'react';
import { RESPONSE_TYPE_LABEL } from '@yorisoi/shared';
import { store } from '../app/services';
import { useApp } from '../app/state';
import { DAY } from '../db/store';
import { fmtDate, useLoad } from '../lib/hooks';
import { can } from '../lib/permissions';
import { Banner, Button, Empty, Page } from '../ui/kit';
import { categoryName } from './support/parts';
import { STATUS_LABEL } from './Patients';
import { printText as M } from '../messages/screens/print';
import { fmt } from '../messages/ja';

/** 印刷（F-08）：申し送り用の1枚（A4）。心のツボ・よく効く声かけ・多い訴え */
export function Print() {
  const { user, patientId, content } = useApp();
  const { data } = useLoad(async () => {
    if (!patientId) return null;
    const scope = store.forPatient(patientId);
    const now = Date.now();
    const [patient, points, stats, templates, utterances] = await Promise.all([
      store.patients.get(patientId),
      scope.carePoints(),
      scope.stats(),
      scope.templates(),
      store.utterances.between('at', now - 30 * DAY, now),
    ]);
    return { now, patient, points: points.filter((p) => p.status === 'approved'), stats, templates, utterances: utterances.filter((u) => u.patientId === patientId) };
  }, [patientId]);
  useEffect(() => {
    if (user && patientId) void store.audit.append(user.id, 'print', patientId, 'view');
  }, [user, patientId]);
  if (!patientId) return <Page title={M.t01 /* 印刷 */}><Empty>{M.t02 /* 患者を選んでください */}</Empty></Page>;
  if (!can(user, 'history', patientId)) return <Page title={M.t01 /* 印刷 */}><Banner tone="alert">{M.t03 /* 見る権限がありません */}</Banner></Page>;
  if (!data?.patient || !content) return <Page title={M.t01 /* 印刷 */}>{M.t04 /* 読み込んでいます… */}</Page>;
  const c = content.bundle;
  const p = data.patient;
  const byCat = new Map<string, number>();
  for (const u of data.utterances) if (u.speaker === 'patient' && u.categoryId && u.categoryId !== 'U99') byCat.set(u.categoryId, (byCat.get(u.categoryId) ?? 0) + 1);
  const topCats = [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const effective = data.stats
    .filter((s) => s.calm > 0 && !s.hidden)
    .sort((a, b) => b.calm / b.used - a.calm / a.used || b.used - a.used)
    .slice(0, 6);
  const tplText = (id: string) => c.templates.find((x) => x.id === id) ?? data.templates.find((x) => x.id === id);
  const kinds = { likes: M.t05 /* 好きな話題・好きなこと */, avoid: M.t06 /* 避ける話題 */, effective: M.t07 /* 効果のあった関わり */ } as const;
  return (
    <Page
      title={M.t01 /* 印刷 */}
      right={
        <Button size="sm" variant="primary" onClick={() => (void store.audit.append(user!.id, 'print', patientId, 'print'), window.print())}>
          {M.t08 /* 🖨 印刷する */}</Button>
      }
    >
      <article className="space-y-4 bg-white p-6 text-black print:p-0">
        <header className="border-b-2 border-black pb-2">
          <h1 className="text-2xl font-bold">{p.callName}{M.t09 /* さん 関わりのメモ */}</h1>
          <p className="text-sm">
            {M.t10 /* 作成日 */}{fmtDate(data.now)} {M.t11 /* ・ 状態 */}{STATUS_LABEL[p.status]}
            {p.facilityRef && fmt(M.t12 /* ・ 管理番号 {0} */, p.facilityRef)}
          </p>
        </header>
        <section>
          <h2 className="font-bold">{M.t13 /* 基本 */}</h2>
          <p className="text-sm">
            {[p.hometown && fmt(M.t14 /* 出身：{0} */, p.hometown), p.occupation && fmt(M.t15 /* 職歴：{0} */, p.occupation), p.family && fmt(M.t16 /* 家族：{0} */, p.family), p.hearing && fmt(M.t17 /* 聴力：{0} */, p.hearing), p.vision && fmt(M.t18 /* 視力：{0} */, p.vision)]
              .filter(Boolean)
              .join(' ・ ') || '—'}
          </p>
        </section>
        <section>
          <h2 className="font-bold">{M.t19 /* 心のツボ */}</h2>
          {(['likes', 'avoid', 'effective'] as const).map((k) => {
            const list = data.points.filter((x) => x.kind === k);
            return (
              <p key={k} className="text-sm">
                <strong>{kinds[k]}：</strong>
                {list.map((x) => x.content).join('、') || '—'}
              </p>
            );
          })}
        </section>
        <section>
          <h2 className="font-bold">{M.t20 /* 落ち着いたことの多い声かけ */}</h2>
          {effective.length === 0 ? (
            <p className="text-sm">—</p>
          ) : (
            <ul className="list-disc pl-5 text-sm">
              {effective.map((s) => {
                const t = tplText(s.templateId);
                const text = t ? ('textPlain' in t ? t.textPlain : t.text) : s.templateId;
                return (
                  <li key={s.templateId}>
                    「{text}」{t && 'type' in t ? `（${RESPONSE_TYPE_LABEL[t.type]}）` : ''} {s.used}{M.t21 /* 回中 */}{s.calm}{M.t22 /* 回 落ち着いた */}</li>
                );
              })}
            </ul>
          )}
        </section>
        <section>
          <h2 className="font-bold">{M.t23 /* 直近30日の多い訴え */}</h2>
          <p className="text-sm">{topCats.map(([id, n]) => fmt(M.t24 /* {0}（{1}回） */, categoryName(c, id), n)).join('、') || '—'}</p>
        </section>
        {p.note && (
          <section>
            <h2 className="font-bold">{M.t25 /* メモ */}</h2>
            <p className="whitespace-pre-wrap text-sm">{p.note}</p>
          </section>
        )}
        <footer className="border-t border-black pt-2 text-xs">{M.t26 /* 寄り添いノート（デモ版）で作成。個人情報を含むた… */}</footer>
      </article>
    </Page>
  );
}
