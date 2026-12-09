import { useEffect, useRef, useState } from 'react';
import type { ContentBundle } from '@yorisoi/content-schema';
import type { AdviceSelection, Candidate, Reason, Selection } from '@yorisoi/engine';
import { RESPONSE_TYPE_LABEL, TIME_OF_DAY_LABEL, type TimeOfDay } from '@yorisoi/shared';
import { adviceNoteText, consultFlagText, fill, reasonText, t, typeStyle } from '../../messages/ja';
import { Button, Card } from '../../ui/kit';
import { FacilityNote } from '../FacilityNote';
import { slideOrder } from '../../lib/slide-order';
import { partsText as M } from '../../messages/screens/parts';
import { fmt } from '../../messages/ja';

export function reasonLabel(r: Reason, content: ContentBundle): string {
  const p: Record<string, string | number> = { ...r.params };
  if (typeof p.tod === 'string') p.tod = TIME_OF_DAY_LABEL[p.tod as TimeOfDay] ?? p.tod;
  const eid = p.emotionId ?? p.emotion;
  if (typeof eid === 'string') p.emotion = content.emotions.find((e) => e.id === eid)?.displayName ?? eid;
  return fill(reasonText[r.code], p);
}

export const categoryName = (content: ContentBundle, id: string | null | undefined): string =>
  (id && content.categories.find((c) => c.id === id)?.displayName) || M.t01 /* （場面なし） */;

export function SelectionCard({
  sel,
  content,
  used,
  onUse,
  onRotate,
  disabled,
}: {
  sel: Selection;
  content: ContentBundle;
  used: boolean;
  onUse: () => void;
  /** 候補を steps 件ぶん送る（P15-02）。負の数で戻る */
  onRotate: (steps: number) => void;
  disabled?: boolean;
}) {
  const st = typeStyle[sel.type];
  // スライドの並び（P15-02）：送るのは輪の回転なので、並びは崩さない。判断し直しで順が変わったら作り直す
  const ids = [sel.templateId, ...sel.next.map((n) => n.templateId)];
  const [base, setBase] = useState<readonly string[]>(ids);
  const order = slideOrder(base, ids);
  if (order !== base) setBase(order);
  const byId = new Map<string, Candidate>([[sel.templateId, sel], ...sel.next.map((n) => [n.templateId, n] as const)]);
  const slides = order.map((id) => byId.get(id)!).filter(Boolean);
  const pos = Math.max(0, order.indexOf(sel.templateId));
  const total = slides.length;

  const scroller = useRef<HTMLDivElement>(null);
  /** 指で送ったときの位置（スクロール位置から求める） */
  const visible = () => {
    const el = scroller.current;
    if (!el || !el.clientWidth) return pos;
    return Math.min(total - 1, Math.max(0, Math.round(el.scrollLeft / el.clientWidth)));
  };
  /**
   * アプリが動かしているスクロールの行き先。着くまでは、途中の位置を「指で選んだ」と見なさない
   * （WebKit は、なめらかなスクロールの途中でスクロールの通知が途切れることがある）
   */
  const target = useRef<number | null>(null);
  const settle = () => {
    const k = visible();
    if (target.current !== null) {
      if (k === target.current) target.current = null;
      return;
    }
    if (k !== pos) onRotate(k - pos);
  };
  /** 指・ホイール・キーで動かしたら、アプリのスクロールより人の操作を優先する */
  const byUser = () => {
    target.current = null;
  };
  // ボタン・キーで送ったら、その候補までスクロールする
  useEffect(() => {
    const el = scroller.current;
    if (!el || !el.clientWidth || visible() === pos) {
      target.current = null;
      return;
    }
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    target.current = pos;
    el.scrollTo({ left: pos * el.clientWidth, behavior: reduce ? 'auto' : 'smooth' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos]);
  // 指を離して止まったら、見えている候補を先頭にする（scrollend がないブラウザは、止まってから少し待つ）
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onScroll = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(settle, 150);
  };
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  return (
    <article className={`rounded-2xl px-4 py-3 ring-2 ${st.ring} ${st.bg} ${used ? 'outline-4 outline-brand outline-offset-2' : ''}`} aria-label={fmt(M.t02 /* {0}の声かけ */, RESPONSE_TYPE_LABEL[sel.type])}>
      <div className="flex items-center gap-2 text-sm font-bold">
        <span className={`rounded-full bg-white px-2 py-0.5 dark:bg-black/30 ${st.fg}`}>
          <span aria-hidden>{st.icon} </span>
          {RESPONSE_TYPE_LABEL[sel.type]}
        </span>
        <span className="text-ink/70 dark:text-white/70">{reasonLabel(sel.reason, content)}</span>
      </div>
      {/* 同じ類型の候補を1件ずつ、左右にスライドして選ぶ（P15-02）。見えている文が「この声かけを使う」の対象 */}
      <div
        ref={scroller}
        onScroll={onScroll}
        onPointerDown={byUser}
        onTouchStart={byUser}
        onWheel={byUser}
        onKeyDown={byUser}
        role="group"
        aria-label={fmt(M.t22 /* {0}の候補（左右にスライド） */, RESPONSE_TYPE_LABEL[sel.type])}
        tabIndex={0}
        className="-mx-1 mt-1 flex rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {slides.map((c, i) => {
          const tpl = content.templates.find((x) => x.id === c.templateId);
          const current = i === pos;
          return (
            <div
              key={c.templateId}
              role="group"
              aria-roledescription={M.t19 /* スライド */}
              aria-label={fmt(M.t18 /* {0} / {1} */, i + 1, total)}
              aria-hidden={!current}
              data-current={current}
              className="w-full shrink-0 snap-center snap-always px-1"
            >
              <p data-slide-text className="text-xl font-bold leading-snug">{c.text}</p>
              {tpl?.deliveryNote && <p className="mt-1 text-sm text-ink/70 dark:text-white/70">{M.t03 /* 伝え方： */}{tpl.deliveryNote}</p>}
              {c.usedPatientWords && <p className="mt-1 text-xs text-ink/75 dark:text-white/75">（{t.support.patientWords}{M.t04 /* を差し込んでいます） */}</p>}
            </div>
          );
        })}
      </div>
      {/* 枠の高さを抑えるため、「この声かけを使う」と ◀ ▶ を1行に並べる（P16-05）。押す場所の大きさは変えない */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <Button
          variant={used ? 'primary' : 'secondary'}
          onClick={() => {
            // 指で送った直後（止まりきる前）でも、見えている文を使う
            if (timer.current) clearTimeout(timer.current);
            settle();
            onUse();
          }}
          disabled={disabled}
          aria-pressed={used}
        >
          {used ? `✓ ${t.support.used}` : t.support.useThis}
        </Button>
        {total > 1 && (
          <div className="flex items-center gap-1" title={fmt(M.t21 /* 左右にスライドすると、ほかの候補（{0}件）を見られます */, total - 1)}>
            <Button variant="ghost" className="!px-4 text-xl" onClick={() => onRotate(-1)} disabled={disabled} aria-label={M.t20 /* 前の候補 */}>
              ◀
            </Button>
            <span className="flex items-center gap-1" aria-hidden>
              {slides.map((c, i) => (
                <span key={c.templateId} className={`h-2 w-2 rounded-full ${i === pos ? 'bg-ink dark:bg-white' : 'bg-black/20 dark:bg-white/30'}`} />
              ))}
            </span>
            <span className="min-w-10 text-center text-sm font-bold text-ink/75 dark:text-white/75" aria-live="polite">
              {fmt(M.t18 /* {0} / {1} */, pos + 1, total)}
            </span>
            <Button variant="ghost" className="!px-4 text-xl" onClick={() => onRotate(1)} disabled={disabled} aria-label={t.support.next /* 次の候補 */}>
              ▶
            </Button>
          </div>
        )}
      </div>
    </article>
  );
}

export function AdvicePanel({
  sel,
  content,
  onLog,
}: {
  sel: AdviceSelection;
  content: ContentBundle;
  onLog?: (patch: { opened?: boolean; checked?: string[]; helpful?: boolean }) => void;
}) {
  const a = sel.advice;
  const [checked, setChecked] = useState<string[]>([]);
  const [helpful, setHelpful] = useState<boolean | null>(null);
  return (
    <Card>
      <details onToggle={(e) => (e.currentTarget as HTMLDetailsElement).open && onLog?.({ opened: true })}>
        <summary className="cursor-pointer text-lg font-bold">
          📋 {t.support.adviceTitle}：{a.title}
        </summary>
        <AdviceBody advice={a} content={content} checked={checked} onCheck={(c) => {
          const next = checked.includes(c) ? checked.filter((x) => x !== c) : [...checked, c];
          setChecked(next);
          onLog?.({ checked: next });
        }} />
        {sel.notes.length > 0 && (
          <div className="mt-3 rounded-xl bg-brand-soft p-3 text-sm dark:bg-white/10">
            <h4 className="font-bold">{M.t05 /* この方の場合 */}</h4>
            <ul className="list-disc pl-5">
              {sel.notes.map((n, i) => {
                const p: Record<string, string | number> = { ...n.params };
                if (typeof p.tod === 'string') p.tod = TIME_OF_DAY_LABEL[p.tod as TimeOfDay] ?? p.tod;
                return <li key={i}>{fill(adviceNoteText[n.code], p)}</li>;
              })}
            </ul>
          </div>
        )}
        {sel.consult.length > 0 && (
          <div className="mt-3 rounded-xl bg-amber-100 p-3 text-sm text-amber-900 dark:bg-amber-900/40 dark:text-amber-100" role="status">
            {sel.consult.map((c, i) => (
              <p key={i}>⚠ {fill(consultFlagText[c.code], c.params)}</p>
            ))}
          </div>
        )}
        {onLog && (
          <div className="mt-3 flex items-center gap-2 text-sm">
            {M.t06 /* 役に立ちましたか？ */}<Button size="sm" variant={helpful === true ? 'primary' : 'secondary'} onClick={() => (setHelpful(true), onLog({ helpful: true }))}>
              {M.t07 /* はい */}</Button>
            <Button size="sm" variant={helpful === false ? 'primary' : 'secondary'} onClick={() => (setHelpful(false), onLog({ helpful: false }))}>
              {M.t08 /* いいえ */}</Button>
          </div>
        )}
      </details>
    </Card>
  );
}

export function AdviceBody({
  advice: a,
  content,
  checked,
  onCheck,
}: {
  advice: ContentBundle['advices'][number];
  content: ContentBundle;
  checked?: string[];
  onCheck?: (c: string) => void;
}) {
  const related = a.relatedTemplateIds.map((id) => content.templates.find((x) => x.id === id)).filter((x) => x !== undefined);
  return (
    <div className="mt-3 space-y-3 text-base">
      {a.feelings && (
        <section>
          <h4 className="text-sm font-bold text-ink/70 dark:text-white/70">{M.t09 /* ご本人の気持ち */}</h4>
          <p>{a.feelings}</p>
        </section>
      )}
      {a.checks.length > 0 && (
        <section>
          <h4 className="text-sm font-bold text-ink/70 dark:text-white/70">{M.t10 /* まず確かめること */}</h4>
          <ul className="space-y-1">
            {a.checks.map((c) => (
              <li key={c}>
                {onCheck ? (
                  <label className="flex min-h-11 items-start gap-2">
                    <input type="checkbox" className="mt-1 size-5 accent-brand" checked={checked?.includes(c) ?? false} onChange={() => onCheck(c)} />
                    <span>{c}</span>
                  </label>
                ) : (
                  <span>□ {c}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {a.points.length > 0 && (
        <section>
          <h4 className="text-sm font-bold text-ink/70 dark:text-white/70">{M.t11 /* 対応のポイント */}</h4>
          <ul className="list-disc space-y-1 pl-5">
            {a.points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </section>
      )}
      {a.avoid.length > 0 && (
        <section>
          <h4 className="text-sm font-bold text-alert">{M.t12 /* 避けたいこと */}</h4>
          <ul className="list-disc space-y-1 pl-5">
            {a.avoid.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </section>
      )}
      {a.environment.length > 0 && (
        <section>
          <h4 className="text-sm font-bold text-ink/70 dark:text-white/70">{M.t13 /* 環境の工夫 */}</h4>
          <ul className="list-disc space-y-1 pl-5">
            {a.environment.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </section>
      )}
      {a.ifNotWorking && (
        <section>
          <h4 className="text-sm font-bold text-ink/70 dark:text-white/70">{M.t14 /* うまくいかないときは */}</h4>
          <p>{a.ifNotWorking}</p>
        </section>
      )}
      {a.consultGuide && (
        <section>
          <h4 className="text-sm font-bold text-ink/70 dark:text-white/70">{M.t15 /* 相談の目安 */}</h4>
          <p>{a.consultGuide}</p>
        </section>
      )}
      {related.length > 0 && (
        <section>
          <h4 className="text-sm font-bold text-ink/70 dark:text-white/70">{M.t16 /* 声かけの例 */}</h4>
          <ul className="space-y-1">
            {related.slice(0, 5).map((x) => (
              <li key={x.id}>
                <span className={`mr-1 text-xs font-bold ${typeStyle[x.type].fg}`}>{RESPONSE_TYPE_LABEL[x.type]}</span>「{x.textPlain}」
              </li>
            ))}
          </ul>
        </section>
      )}
      <FacilityNote caseId={a.id} />
      {a.draftFields.length > 0 && <p className="text-xs text-amber-800 dark:text-amber-300">{M.t17 /* ※ 一部は原案から補った内容です（監修前）。 */}</p>}
    </div>
  );
}
