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
  if (!patientId) return <Page title="印刷"><Empty>患者を選んでください</Empty></Page>;
  if (!can(user, 'history', patientId)) return <Page title="印刷"><Banner tone="alert">見る権限がありません</Banner></Page>;
  if (!data?.patient || !content) return <Page title="印刷">読み込んでいます…</Page>;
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
  const kinds = { likes: '好きな話題・好きなこと', avoid: '避ける話題', effective: '効果のあった関わり' } as const;
  return (
    <Page
      title="印刷"
      right={
        <Button size="sm" variant="primary" onClick={() => (void store.audit.append(user!.id, 'print', patientId, 'print'), window.print())}>
          🖨 印刷する
        </Button>
      }
    >
      <article className="space-y-4 bg-white p-6 text-black print:p-0">
        <header className="border-b-2 border-black pb-2">
          <h1 className="text-2xl font-bold">{p.callName}さん 関わりのメモ</h1>
          <p className="text-sm">
            作成日 {fmtDate(data.now)} ・ 状態 {STATUS_LABEL[p.status]}
            {p.facilityRef && ` ・ 管理番号 ${p.facilityRef}`}
          </p>
        </header>
        <section>
          <h2 className="font-bold">基本</h2>
          <p className="text-sm">
            {[p.hometown && `出身：${p.hometown}`, p.occupation && `職歴：${p.occupation}`, p.family && `家族：${p.family}`, p.hearing && `聴力：${p.hearing}`, p.vision && `視力：${p.vision}`]
              .filter(Boolean)
              .join(' ・ ') || '—'}
          </p>
        </section>
        <section>
          <h2 className="font-bold">心のツボ</h2>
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
          <h2 className="font-bold">落ち着いたことの多い声かけ</h2>
          {effective.length === 0 ? (
            <p className="text-sm">—</p>
          ) : (
            <ul className="list-disc pl-5 text-sm">
              {effective.map((s) => {
                const t = tplText(s.templateId);
                const text = t ? ('textPlain' in t ? t.textPlain : t.text) : s.templateId;
                return (
                  <li key={s.templateId}>
                    「{text}」{t && 'type' in t ? `（${RESPONSE_TYPE_LABEL[t.type]}）` : ''} {s.used}回中{s.calm}回 落ち着いた
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section>
          <h2 className="font-bold">直近30日の多い訴え</h2>
          <p className="text-sm">{topCats.map(([id, n]) => `${categoryName(c, id)}（${n}回）`).join('、') || '—'}</p>
        </section>
        {p.note && (
          <section>
            <h2 className="font-bold">メモ</h2>
            <p className="whitespace-pre-wrap text-sm">{p.note}</p>
          </section>
        )}
        <footer className="border-t border-black pt-2 text-xs">寄り添いノート（デモ版）で作成。個人情報を含むため、取り扱いに注意してください。</footer>
      </article>
    </Page>
  );
}
