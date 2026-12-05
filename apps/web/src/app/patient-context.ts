/**
 * 判断型AIに渡す、選択中の患者のコンテキストを作る（選択中の患者のデータだけを使う：F-05）
 */
import type { ContentBundle, Template } from '@yorisoi/content-schema';
import type { CarePoint, PatientContext, PatientHistory, TemplateStat } from '@yorisoi/engine';
import type { Patient, PatientTemplateRec } from '../db/types';
import { DAY } from '../db/store';
import { store } from './services';
import { patientContextText as M } from '../messages/screens/patientContext';

export function toTemplate(p: PatientTemplateRec, content: ContentBundle): Template {
  const examples = content.categories.filter((c) => p.categoryIds.includes(c.id)).flatMap((c) => c.examples);
  return {
    id: p.id,
    version: 1,
    text: p.text,
    textPlain: p.text.replace(/\{[^}]+\}/gu, '').trim() || p.text,
    slots: [],
    categoryIds: p.categoryIds,
    type: p.type,
    emotionIds: [],
    intensity: null,
    conditions: { excludeTimes: [], onlyTimes: [], excludeWhen: [], requiresProfile: [], excludeProfile: [] },
    role: 'normal',
    hasQuestion: /[？?]/u.test(p.text),
    timeHints: [],
    expectedUtterances: examples.length ? examples : [p.text],
    expectedUtterancesDraft: false,
    editedFromSource: false,
    sources: [M.t01 /* 患者専用 */],
    review: { reviewer: p.approvedBy, approvedAt: undefined },
    patientId: p.patientId,
  };
}

export async function buildPatientContext(patient: Patient, content: ContentBundle, staffName: string | undefined, now: number): Promise<PatientContext> {
  const scope = store.forPatient(patient.id);
  const [points, templates, stats, sessions, utterances, adviceLogs] = await Promise.all([
    scope.carePoints(),
    scope.templates(),
    scope.stats(),
    scope.sessions(),
    store.utterances.between('at', now - 30 * DAY, now).then((us) => us.filter((u) => u.patientId === patient.id)),
    scope.adviceLogs(),
  ]);
  const carePoints: CarePoint[] = points
    .filter((p) => p.status === 'approved')
    .map((p) => ({ id: p.id, kind: p.kind, content: p.content, categoryIds: p.categoryIds }));
  const statMap: Record<string, TemplateStat> = {};
  for (const s of stats) statMap[s.templateId] = s;
  const history: PatientHistory = {
    appeals: utterances
      .filter((u) => u.speaker === 'patient' && u.categoryId && u.categoryId !== 'U99')
      .map((u) => ({ categoryId: u.categoryId!, at: u.at })),
    outcomes: sessions
      .filter((s) => s.outcome)
      .sort((a, b) => b.startedAt - a.startedAt)
      .map((s) => ({
        at: s.startedAt,
        outcome: s.outcome!,
        categoryId: Object.entries(s.summary.categories).sort((a, b) => b[1] - a[1])[0]?.[0],
        templateIds: s.summary.usedTemplateIds,
      })),
    adviceFeedback: adviceLogs.filter((a) => a.helpful !== undefined).map((a) => ({ caseId: a.caseId, helpful: a.helpful! })),
  };
  return {
    profile: {
      id: patient.id,
      callName: patient.callName,
      hometown: patient.hometown,
      flags: patient.flags,
      carePoints,
      mealTimes: patient.mealTimes,
    },
    stats: statMap,
    ownTemplates: templates.filter((t) => t.status === 'approved').map((t) => toTemplate(t, content)),
    history,
    staffName,
  };
}
