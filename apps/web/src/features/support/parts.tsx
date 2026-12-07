import { useState } from 'react';
import type { ContentBundle } from '@yorisoi/content-schema';
import type { AdviceSelection, Reason, Selection } from '@yorisoi/engine';
import { RESPONSE_TYPE_LABEL, TIME_OF_DAY_LABEL, type TimeOfDay } from '@yorisoi/shared';
import { adviceNoteText, consultFlagText, fill, reasonText, t, typeStyle } from '../../messages/ja';
import { Button, Card } from '../../ui/kit';
import { FacilityNote } from '../FacilityNote';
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
  onPick,
  disabled,
}: {
  sel: Selection;
  content: ContentBundle;
  used: boolean;
  onUse: () => void;
  /** 「ほかの候補」の index 番目を先頭にする（P14-02） */
  onPick: (index: number) => void;
  disabled?: boolean;
}) {
  const st = typeStyle[sel.type];
  const tpl = content.templates.find((x) => x.id === sel.templateId);
  return (
    <article className={`rounded-2xl p-4 ring-2 ${st.ring} ${st.bg} ${used ? 'outline-4 outline-brand outline-offset-2' : ''}`} aria-label={fmt(M.t02 /* {0}の声かけ */, RESPONSE_TYPE_LABEL[sel.type])}>
      <div className="flex items-center gap-2 text-sm font-bold">
        <span className={`rounded-full bg-white px-2 py-0.5 dark:bg-black/30 ${st.fg}`}>
          <span aria-hidden>{st.icon} </span>
          {RESPONSE_TYPE_LABEL[sel.type]}
        </span>
        <span className="text-ink/70 dark:text-white/70">{reasonLabel(sel.reason, content)}</span>
      </div>
      <p className="mt-2 text-2xl font-bold leading-snug">{sel.text}</p>
      {tpl?.deliveryNote && <p className="mt-1 text-sm text-ink/70 dark:text-white/70">{M.t03 /* 伝え方： */}{tpl.deliveryNote}</p>}
      {sel.usedPatientWords && <p className="mt-1 text-xs text-ink/75 dark:text-white/75">（{t.support.patientWords}{M.t04 /* を差し込んでいます） */}</p>}
      <div className="mt-3 flex gap-2">
        <Button variant={used ? 'primary' : 'secondary'} onClick={onUse} disabled={disabled} aria-pressed={used}>
          {used ? `✓ ${t.support.used}` : t.support.useThis}
        </Button>
      </div>
      {/* 同じ類型のほかの候補（P14-02）。押すと、その文を上の大きな文と入れ替える */}
      {sel.next.length > 0 && (
        <div className="mt-3 border-t border-black/10 pt-2 dark:border-white/15">
          <p className="text-sm font-bold text-ink/75 dark:text-white/75">{fmt(M.t18 /* ほかの候補（{0}件） */, sel.next.length)}</p>
          <ul className="mt-1 space-y-1">
            {sel.next.map((n, i) => (
              <li key={n.templateId}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-start gap-2 rounded-xl px-2 py-1.5 text-left text-base leading-snug hover:bg-white/70 disabled:opacity-50 dark:hover:bg-black/20"
                  onClick={() => onPick(i)}
                  disabled={disabled}
                >
                  <span aria-hidden className="mt-0.5 shrink-0 text-sm font-bold text-ink/75 dark:text-white/75">{i + 2}.</span>
                  <span>
                    <span className="sr-only">{M.t19 /* この候補にする： */}</span>
                    {n.text}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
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
