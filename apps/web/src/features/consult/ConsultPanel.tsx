import { useEffect, useRef, useState } from 'react';
import type { ConsultOutput, PatientContext } from '@yorisoi/engine';
import { TIME_OF_DAY_LABEL, TIMES_OF_DAY, type TimeOfDay } from '@yorisoi/shared';
import { ai } from '../../ai/client';
import { newId, store } from '../../app/services';
import { useApp } from '../../app/state';
import type { ConsultLogRec } from '../../db/types';
import { nowMs } from '../../lib/hooks';
import { Banner, Button, Card, Chip, Empty } from '../../ui/kit';
import { AdviceBody } from '../support/parts';
import { consultPanelText as M } from '../../messages/screens/consultPanel';
import { fmt } from '../../messages/ja';

/**
 * 状況相談（F-14「こんな時どうする？」）：説明やキーワードから、合うケース別アドバイスを最大3件示す。
 * 合わないときは、場面か時間帯を1〜2問だけ尋ねて絞り込む
 */
export function ConsultPanel({ initialText = '', ctx, inputKind = 'keyword' }: { initialText?: string; ctx?: PatientContext | null; inputKind?: 'voice' | 'keyword' }) {
  const { content, user, patientId } = useApp();
  const [text, setText] = useState(initialText);
  const [tags, setTags] = useState<string[]>([]);
  const [tod, setTod] = useState<TimeOfDay | undefined>();
  const [out, setOut] = useState<ConsultOutput | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const logRef = useRef<ConsultLogRec | null>(null);

  async function run(nextTags = tags, nextTod = tod, q = text) {
    if (!q.trim() && nextTags.length === 0) return;
    setBusy(true);
    try {
      const r = await ai().consult({ text: q, tags: nextTags, timeOfDay: nextTod, ctx: ctx ?? null });
      setOut(r);
      setOpen(r.results[0]?.advice.id ?? null);
      const log: ConsultLogRec = {
        id: logRef.current?.id ?? newId(),
        at: Date.now(),
        userId: user!.id,
        patientId: ctx?.profile.id ?? patientId ?? undefined,
        inputKind,
        text: q,
        tags: r.tags,
        results: r.results.map((x) => x.advice.id),
        opened: r.results[0] ? [r.results[0].advice.id] : [],
        feedback: logRef.current?.feedback ?? [],
        noMatch: r.noMatch,
      };
      logRef.current = log;
      await store.consultLogs.put(log);
      if (r.noMatch) await store.noMatch.put({ id: newId(), at: log.at, kind: 'consult', categoryId: null });
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    // 開いたときに一度だけ、渡された言葉で探す（Worker への問い合わせ）
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (initialText) void run([], undefined, initialText);
    // 最初の1回だけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function feedback(caseId: string, helpful: boolean) {
    const log = logRef.current;
    if (!log) return;
    log.feedback = [...log.feedback.filter((f) => f.caseId !== caseId), { caseId, helpful }];
    await store.consultLogs.put(log);
    if (ctx?.profile.id ?? patientId) {
      await store.adviceLogs.put({ id: newId(), patientId: ctx?.profile.id ?? patientId ?? undefined, caseId, at: nowMs(), opened: true, checked: [], helpful, consultShown: false });
    }
  }

  async function openCase(id: string) {
    setOpen(open === id ? null : id);
    const log = logRef.current;
    if (log && !log.opened.includes(id)) {
      log.opened = [...log.opened, id];
      await store.consultLogs.put(log);
    }
  }

  if (!content) return null;
  const c = content.bundle;
  const sceneName = (id: string) => c.scenes.find((s) => s.id === id)?.name ?? c.behaviors.find((b) => b.id === id)?.name ?? id;

  return (
    <div className="space-y-4">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <label className="flex-1">
          <span className="sr-only">{M.t01 /* 困っていること */}</span>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={M.t02 /* 例：夕方になると家に帰ると言って玄関に行く */}
            className="min-h-12 w-full rounded-xl border-2 border-black/15 bg-white px-3 dark:border-white/20 dark:bg-[#121816]"
          />
        </label>
        <Button type="submit" variant="primary" disabled={busy}>
          {M.t03 /* 探す */}</Button>
      </form>
      <details>
        <summary className="cursor-pointer text-sm font-bold">{M.t04 /* 場面から選ぶ */}</summary>
        <div className="mt-2 flex flex-wrap gap-2">
          {c.scenes.map((s) => (
            <Chip
              key={s.id}
              selected={tags.includes(s.id)}
              onClick={() => {
                const next = tags.includes(s.id) ? tags.filter((x) => x !== s.id) : [...tags, s.id];
                setTags(next);
                void run(next);
              }}
            >
              {s.name}
            </Chip>
          ))}
        </div>
      </details>

      {out && (
        <>
          {out.emergency.length > 0 && (
            <Banner tone="alert">
              {M.t05 /* 命や安全に関わるかもしれません。まず本人の安全を… */}</Banner>
          )}
          {out.medical.length > 0 && <Banner tone="warn">{M.t06 /* 薬・病気・治療のことは、看護師・主治医に相談して… */}</Banner>}
          {out.words.length > 0 && <p className="text-sm text-ink/70 dark:text-white/70">{M.t07 /* 読み取った言葉： */}{out.words.join('、')}</p>}
          {out.questions.map((q) => (
            <Card key={q.kind} className="bg-amber-50 dark:bg-amber-950/40">
              <p className="mb-2 font-bold">{q.kind === 'time' ? M.t08 /* いつごろのことですか？ */ : M.t09 /* どんな場面ですか？ */}</p>
              <div className="flex flex-wrap gap-2">
                {q.options.map((o) =>
                  q.kind === 'time' ? (
                    <Chip
                      key={o}
                      selected={tod === o}
                      onClick={() => {
                        const v = TIMES_OF_DAY.includes(o as TimeOfDay) ? (o as TimeOfDay) : undefined;
                        setTod(v);
                        void run(tags, v);
                      }}
                    >
                      {TIME_OF_DAY_LABEL[o as TimeOfDay] ?? o}
                    </Chip>
                  ) : (
                    <Chip
                      key={o}
                      selected={tags.includes(o)}
                      onClick={() => {
                        const next = [...tags.filter((x) => x !== o), o];
                        setTags(next);
                        void run(next);
                      }}
                    >
                      {sceneName(o)}
                    </Chip>
                  ),
                )}
              </div>
            </Card>
          ))}
          {out.results.length === 0 ? (
            <Empty>
              {M.t10 /* 合うアドバイスが見つかりませんでした。 */}{out.basics.length > 0 && (
                <span className="mt-2 block text-left">
                  {M.t11 /* まずは基本： */}{out.basics.map((b) => (
                    <span key={b} className="block">
                      ・{b}
                    </span>
                  ))}
                </span>
              )}
            </Empty>
          ) : (
            <ol className="space-y-3">
              {out.results.map((r) => (
                <li key={r.advice.id}>
                  <Card>
                    <button type="button" className="w-full text-left" onClick={() => void openCase(r.advice.id)} aria-expanded={open === r.advice.id}>
                      <span className="text-lg font-bold">{r.advice.title}</span>
                      <span className="mt-1 block text-xs text-ink/75 dark:text-white/75">
                        {r.matchedTags.length > 0 && fmt(M.t12 /* 合う場面：{0} ・ */, r.matchedTags.map(sceneName).join('、'))}
                        {r.matchedTime && M.t13 /* 時間帯が合う ・ */}
                        {r.helpfulBefore && M.t14 /* 前に「役に立った」 */}
                      </span>
                    </button>
                    {open === r.advice.id && (
                      <>
                        <AdviceBody advice={r.advice} content={c} />
                        <div className="mt-3 flex items-center gap-2 text-sm">
                          {M.t15 /* 役に立ちましたか？ */}<Button size="sm" onClick={() => void feedback(r.advice.id, true)}>
                            {M.t16 /* はい */}</Button>
                          <Button size="sm" onClick={() => void feedback(r.advice.id, false)}>
                            {M.t17 /* いいえ */}</Button>
                        </div>
                      </>
                    )}
                  </Card>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </div>
  );
}
