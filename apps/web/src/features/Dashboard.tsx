import { useEffect, useMemo, useState } from 'react';
import { OUTCOME_LABEL, RISK_LABEL, TIME_OF_DAY_LABEL, TIMES_OF_DAY, timeOfDayOf, type RiskKind } from '@yorisoi/shared';
import { store } from '../app/services';
import { useApp } from '../app/state';
import { DAY } from '../db/store';
import { useLoad } from '../lib/hooks';
import { can } from '../lib/permissions';
import { Banner, Card, Chip, Empty, Page } from '../ui/kit';
import { categoryName } from './support/parts';
import { dashboardText as M } from '../messages/screens/dashboard';
import { fmt } from '../messages/ja';

/**
 * 横棒の一覧（1系列なので凡例は付けず、値を行ごとに文字で示す。表として読み上げられる）
 */
function BarList({ title, rows, unit = M.t01 /* 回 */ }: { title: string; rows: { label: string; value: number; note?: string }[]; unit?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <Card>
      <h2 className="mb-2 font-bold">{title}</h2>
      {rows.length === 0 ? (
        <Empty>{M.t02 /* 記録がありません */}</Empty>
      ) : (
        <table className="w-full text-sm">
          <caption className="sr-only">{title}</caption>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} title={`${r.label}：${r.value}${unit}${r.note ? `（${r.note}）` : ''}`} className="hover:bg-black/5 dark:hover:bg-white/5">
                <th scope="row" className="w-40 py-1 pr-2 text-left font-normal">
                  {r.label}
                </th>
                <td className="py-1" aria-hidden>
                  <span className="block h-3 rounded-r-[4px] bg-brand dark:bg-[#7fbfa8]" style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} />
                </td>
                <td className="w-24 py-1 pl-2 text-right tabular-nums">
                  {r.value}
                  {unit}
                  {r.note && <span className="block text-xs text-ink/75 dark:text-white/75">{r.note}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

/** 振り返り（F-09）：直近の訴えの傾向・時間帯・評価・よく効いた声かけ。患者を選ばなければ全員分 */
export function Dashboard() {
  const { user, patientId, content } = useApp();
  const [days, setDays] = useState(30);
  const [scope, setScope] = useState<'patient' | 'all'>(patientId ? 'patient' : 'all');
  useEffect(() => {
    if (user) void store.audit.append(user.id, 'view-dashboard', scope === 'patient' ? (patientId ?? undefined) : undefined);
  }, [user, scope, patientId]);
  const { data } = useLoad(async () => {
    const now = Date.now();
    const from = now - days * DAY;
    const pid = scope === 'patient' ? patientId : null;
    const [utterances, sessions, stats, consultLogs] = await Promise.all([
      store.utterances.between('at', from, now),
      store.sessions.between('startedAt', from, now),
      pid ? store.forPatient(pid).stats() : store.templateStats.all(),
      store.consultLogs.between('at', from, now),
    ]);
    const mine = <T extends { patientId?: string }>(xs: T[]) => (pid ? xs.filter((x) => x.patientId === pid) : xs);
    return { utterances: mine(utterances), sessions: mine(sessions), stats, consultLogs: mine(consultLogs) };
  }, [days, scope, patientId]);

  const view = useMemo(() => {
    if (!data || !content) return null;
    const c = content.bundle;
    const appeals = data.utterances.filter((u) => u.speaker === 'patient' && u.categoryId && u.categoryId !== 'U99');
    const byCat = new Map<string, number>();
    for (const u of appeals) byCat.set(u.categoryId!, (byCat.get(u.categoryId!) ?? 0) + 1);
    const byTime = new Map<string, number>();
    for (const u of appeals) {
      const tod = timeOfDayOf(u.at);
      byTime.set(tod, (byTime.get(tod) ?? 0) + 1);
    }
    const rated = data.sessions.filter((s) => s.outcome);
    const outcomes = (['calm', 'unchanged', 'worse'] as const).map((o) => {
      const n = rated.filter((s) => s.outcome === o).length;
      return { label: OUTCOME_LABEL[o], value: n, note: rated.length ? `${Math.round((n / rated.length) * 100)}%` : undefined };
    });
    const risks = new Map<RiskKind, number>();
    for (const s of data.sessions) for (const r of s.risks) risks.set(r.risk, (risks.get(r.risk) ?? 0) + 1);
    const effective = data.stats
      .filter((s) => s.used >= 2)
      .map((s) => ({ s, rate: s.calm / s.used }))
      .sort((a, b) => b.rate - a.rate || b.s.used - a.s.used || (a.s.templateId < b.s.templateId ? -1 : 1))
      .slice(0, 8)
      .map(({ s }) => ({
        label: c.templates.find((x) => x.id === s.templateId)?.textPlain ?? M.t03 /* （この方のための声かけ） */,
        value: s.calm,
        note: fmt(M.t04 /* {0}回中 */, s.used),
      }));
    return {
      byCat: [...byCat.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([id, n]) => ({ label: categoryName(c, id), value: n })),
      byTime: TIMES_OF_DAY.map((t) => ({ label: TIME_OF_DAY_LABEL[t], value: byTime.get(t) ?? 0 })),
      outcomes,
      risks: [...risks.entries()].map(([r, n]) => ({ label: RISK_LABEL[r], value: n })),
      effective,
      consults: data.consultLogs.length,
      noMatch: data.consultLogs.filter((x) => x.noMatch).length,
      sessions: data.sessions.length,
    };
  }, [data, content]);

  if (!can(user, 'dashboard')) return <Page title={M.t05 /* 振り返り */}><Banner tone="alert">{M.t06 /* 見る権限がありません */}</Banner></Page>;
  return (
    <Page title={M.t05 /* 振り返り */}>
      <div className="flex flex-wrap gap-2">
        {patientId && (
          <>
            <Chip selected={scope === 'patient'} onClick={() => setScope('patient')}>
              {M.t07 /* 選択中の方 */}</Chip>
            <Chip selected={scope === 'all'} onClick={() => setScope('all')}>
              {M.t08 /* 全員 */}</Chip>
          </>
        )}
        {[7, 30, 90].map((d) => (
          <Chip key={d} selected={days === d} onClick={() => setDays(d)}>
            {M.t09 /* 直近 */}{d}{M.t10 /* 日 */}</Chip>
        ))}
      </div>
      {!view ? (
        <p>{M.t11 /* 読み込んでいます… */}</p>
      ) : (
        <>
          <Card className="grid grid-cols-3 gap-2 text-center">
            <div>
              <p className="text-3xl font-bold tabular-nums">{view.sessions}</p>
              <p className="text-xs">{M.t12 /* 対話 */}</p>
            </div>
            <div>
              <p className="text-3xl font-bold tabular-nums">{view.byCat.reduce((n, r) => n + r.value, 0)}</p>
              <p className="text-xs">{M.t13 /* 訴え */}</p>
            </div>
            <div>
              <p className="text-3xl font-bold tabular-nums">{view.consults}</p>
              <p className="text-xs">{M.t14 /* 相談（合わなかった */}{view.noMatch}）</p>
            </div>
          </Card>
          <BarList title={M.t15 /* 訴えの多い場面 */} rows={view.byCat} />
          <BarList title={M.t16 /* 時間帯 */} rows={view.byTime} />
          <BarList title={M.t17 /* 対話のあとの様子 */} rows={view.outcomes} />
          <BarList title={M.t18 /* 落ち着いたことの多い声かけ（2回以上使ったもの） */} rows={view.effective} />
          {view.risks.length > 0 && <BarList title={M.t19 /* 安全の確認 */} rows={view.risks} />}
        </>
      )}
    </Page>
  );
}
