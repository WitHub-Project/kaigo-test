/**
 * 差し込みと最終確認（P4-13、仕様5.2）
 */
import type { Template } from '@yorisoi/content-schema';
import { lintUtteranceText } from '@yorisoi/content-rules';
import { greetingOf, type TimeOfDay } from '@yorisoi/shared';
import { fold } from './text';
import type { PatientContext } from './types';

export interface SlotValues {
  本人の言葉?: string;
  呼び名?: string;
  故郷?: string;
  好きな話題?: string;
  職員名?: string;
  食事の時刻?: string;
  あいさつ?: string;
  曜日?: string;
  令和の年?: string;
}

/** 曜日と令和の年は、注入された時刻（Clock）から決める（決定的） */
export function slotValues(ctx: PatientContext | null, tod: TimeOfDay, patientWords: string | undefined, now?: number): SlotValues {
  const d = now === undefined ? null : new Date(now);
  const p = ctx?.profile;
  const likes = p?.carePoints.filter((c) => c.kind === 'likes').map((c) => c.content) ?? [];
  const meal =
    tod === 'early' || tod === 'morning'
      ? p?.mealTimes?.breakfast
      : tod === 'daytime'
        ? p?.mealTimes?.lunch
        : p?.mealTimes?.dinner;
  return {
    本人の言葉: patientWords,
    呼び名: p?.callName || undefined,
    故郷: p?.hometown || undefined,
    好きな話題: likes[0],
    職員名: ctx?.staffName || undefined,
    食事の時刻: meal,
    あいさつ: greetingOf(tod),
    曜日: d ? `${'日月火水木金土'[d.getDay()]}曜日` : undefined,
    令和の年: d && d.getFullYear() >= 2019 ? String(d.getFullYear() - 2018) : undefined,
  };
}

function fill(text: string, v: SlotValues): string | null {
  let ok = true;
  const out = text.replace(/\{([^}]+)\}/gu, (_, name: string) => {
    const val = v[name as keyof SlotValues];
    if (!val) ok = false;
    return val ?? '';
  });
  return ok ? out : null;
}

/** 安全のための最終確認で落とす規則（長さは差し込みで変わるため見ない） */
const FINAL_RULES = new Set(['no-why', 'no-denial', 'no-command', 'no-childish', 'no-impersonation', 'no-unsafe-promise', 'no-jargon']);

export interface Rendered {
  text: string;
  usedPatientWords: boolean;
}

/** 本文に差し込めなければ差し込みなしの文を使う。どちらも条件に合わなければ null */
export function render(t: Template, v: SlotValues, avoidTopics: string[]): Rendered | null {
  const avoid = avoidTopics.map(fold).filter(Boolean);
  const okText = (s: string) =>
    !avoid.some((a) => fold(s).includes(a)) &&
    !lintUtteranceText(s).some((f) => f.severity === 'error' && FINAL_RULES.has(f.rule));
  const full = fill(t.text, v);
  if (full !== null && okText(full)) return { text: full, usedPatientWords: t.slots.includes('本人の言葉') };
  const plain = fill(t.textPlain, v);
  if (plain !== null && okText(plain)) return { text: plain, usedPatientWords: false };
  return null;
}
