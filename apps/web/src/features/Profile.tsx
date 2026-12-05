import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { hasErrors, lintUtteranceText } from '@yorisoi/content-rules';
import { restoreStat, suggestCarePoints } from '@yorisoi/engine';
import { PROFILE_FLAGS, PROFILE_FLAG_LABEL, RESPONSE_TYPES, RESPONSE_TYPE_LABEL, type ResponseType } from '@yorisoi/shared';
import { newId, store } from '../app/services';
import { useApp } from '../app/state';
import { PatientLimitError } from '../db/store';
import type { CarePointRec, Patient, PatientStatus, PatientTemplateRec } from '../db/types';
import { useLoad } from '../lib/hooks';
import { can } from '../lib/permissions';
import { t } from '../messages/ja';
import { Banner, Button, Card, Chip, Empty, Field, Page, Select, TextArea, Toggle } from '../ui/kit';
import { STATUS_LABEL } from './Patients';
import { profileText as M } from '../messages/screens/profile';
import { fmt } from '../messages/ja';

const KIND_LABEL: Record<CarePointRec['kind'], string> = { likes: M.t01 /* 好きな話題・好きなこと */, avoid: M.t02 /* 避ける話題 */, effective: M.t03 /* 効果のあった声かけ・関わり */ };

export function Profile() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const { user, content } = useApp();
  const { data, reload } = useLoad(async () => {
    const scope = store.forPatient(id);
    const [patient, points, templates, stats] = await Promise.all([store.patients.get(id), scope.carePoints(), scope.templates(), scope.stats()]);
    return { patient, points, templates, stats };
  }, [id]);
  const [draft, setDraft] = useState<Patient | null>(null);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'alert'; text: string } | null>(null);
  const p = draft ?? data?.patient;
  const templatesById = useMemo(() => new Map(content?.bundle.templates.map((x) => [x.id, x]) ?? []), [content]);
  if (!data || !p || !content) return <Page title={M.t04 /* プロフィール */}>{t.common.loading}</Page>;
  if (!can(user, 'profile-edit', id)) return <Page title={M.t04 /* プロフィール */}><Banner tone="alert">{M.t05 /* この方の情報は見られません */}</Banner></Page>;
  const set = <K extends keyof Patient>(k: K, v: Patient[K]) => setDraft({ ...p, [k]: v });
  const isAdmin = user?.role === 'admin';

  async function save(next: Patient = p!) {
    try {
      await store.savePatient(next);
      setDraft(null);
      setMsg({ tone: 'ok', text: M.t06 /* 保存しました */ });
      reload();
    } catch (e) {
      setMsg({ tone: 'alert', text: e instanceof PatientLimitError ? e.message : String(e) });
    }
  }

  const suggestions = suggestCarePoints(
    Object.fromEntries(data.stats.map((s) => [s.templateId, s])),
    templatesById,
    data.points.map((x) => x.content),
  );
  const hidden = data.stats.filter((s) => s.hidden || s.worse >= content.bundle.scoring.hideAfterWorse);

  return (
    <Page title={fmt(M.t07 /* {0}さんのプロフィール */, p.callName)}>
      {msg && <Banner tone={msg.tone}>{msg.text}</Banner>}
      <Card className="space-y-3">
        <h2 className="text-lg font-bold">{M.t08 /* 基本情報 */}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={M.t09 /* 呼ばれたい名前 */} value={p.callName} onChange={(e) => set('callName', e.target.value)} />
          <Field label={M.t10 /* 生まれた年 */} type="number" inputMode="numeric" value={p.birthYear ?? ''} onChange={(e) => set('birthYear', e.target.value ? Number(e.target.value) : undefined)} />
          <Field label={M.t11 /* 出身地（声かけの「故郷」） */} value={p.hometown ?? ''} onChange={(e) => set('hometown', e.target.value || undefined)} />
          <Field label={M.t12 /* 職歴 */} value={p.occupation ?? ''} onChange={(e) => set('occupation', e.target.value || undefined)} />
          <Field label={M.t13 /* 家族構成 */} value={p.family ?? ''} onChange={(e) => set('family', e.target.value || undefined)} />
          <Field label={M.t14 /* 施設の管理番号 */} value={p.facilityRef ?? ''} onChange={(e) => set('facilityRef', e.target.value || undefined)} />
          <Field label={M.t15 /* 聴力 */} value={p.hearing ?? ''} onChange={(e) => set('hearing', e.target.value || undefined)} />
          <Field label={M.t16 /* 視力 */} value={p.vision ?? ''} onChange={(e) => set('vision', e.target.value || undefined)} />
          <Field label={M.t17 /* 朝食の時刻 */} placeholder={M.t18 /* 例：7時半 */} value={p.mealTimes?.breakfast ?? ''} onChange={(e) => set('mealTimes', { ...p.mealTimes, breakfast: e.target.value || undefined })} />
          <Field label={M.t19 /* 昼食の時刻 */} placeholder={M.t20 /* 例：12時 */} value={p.mealTimes?.lunch ?? ''} onChange={(e) => set('mealTimes', { ...p.mealTimes, lunch: e.target.value || undefined })} />
          <Field label={M.t21 /* 夕食の時刻 */} placeholder={M.t22 /* 例：6時 */} value={p.mealTimes?.dinner ?? ''} onChange={(e) => set('mealTimes', { ...p.mealTimes, dinner: e.target.value || undefined })} />
          <Select
            label={M.t23 /* 既定の入力方法 */}
            value={p.defaultInputMethod}
            onChange={(v) => set('defaultInputMethod', v)}
            options={[
              { value: 'direct', label: M.t24 /* 直接（本人の声を聞き取る） */ },
              { value: 'assist', label: M.t25 /* 音声アシスト（介護者が復唱する） */ },
            ]}
          />
        </div>
        <fieldset>
          <legend className="mb-1 text-sm font-bold">{M.t26 /* 声かけの条件に使う情報 */}</legend>
          <div className="flex flex-wrap gap-2">
            {PROFILE_FLAGS.map((f) => (
              <Chip key={f} selected={p.flags.includes(f)} onClick={() => set('flags', p.flags.includes(f) ? p.flags.filter((x) => x !== f) : [...p.flags, f])}>
                {PROFILE_FLAG_LABEL[f]}
              </Chip>
            ))}
          </div>
        </fieldset>
        <TextArea label={M.t27 /* メモ */} value={p.note ?? ''} onChange={(v) => set('note', v || undefined)} rows={2} />
        <Toggle label={fmt(M.t28 /* 同意を得ている（{0}） */, p.consent.by)} checked={p.consent.obtained} onChange={(v) => set('consent', { ...p.consent, obtained: v, at: v ? Date.now() : undefined })} />
        {can(user, 'patient-manage') && (
          <Select<PatientStatus>
            label={M.t29 /* 状態 */}
            value={p.status}
            onChange={(v) => set('status', v)}
            options={(['active', 'readonly', ...(can(user, 'patient-archive') ? (['archived'] as const) : [])] as PatientStatus[]).map((s) => ({ value: s, label: STATUS_LABEL[s] }))}
          />
        )}
        <Button variant="primary" disabled={!draft} onClick={() => void save()}>
          {t.common.save}
        </Button>
      </Card>

      <CarePoints patientId={id} points={data.points} onChange={reload} suggestions={suggestions} />
      <OwnTemplates patientId={id} templates={data.templates} onChange={reload} />

      <Card className="space-y-2">
        <h2 className="text-lg font-bold">{M.t30 /* この方では表示しない文 */}</h2>
        <p className="text-sm text-ink/70 dark:text-white/70">{M.t31 /* 「悪化した」が */}{content.bundle.scoring.hideAfterWorse}{M.t32 /* 回以上あった文と、手動で外した文です。 */}</p>
        {hidden.length === 0 ? (
          <Empty>{M.t33 /* ありません */}</Empty>
        ) : (
          <ul className="divide-y divide-black/5 dark:divide-white/10">
            {hidden.map((s) => (
              <li key={s.id} className="flex items-center gap-2 py-2">
                <span className="flex-1">{templatesById.get(s.templateId)?.textPlain ?? s.templateId}</span>
                {can(user, 'restore-hidden') && (
                  <Button size="sm" onClick={() => void store.templateStats.put({ ...s, ...restoreStat(s) }).then(reload)}>
                    {M.t34 /* 戻す */}</Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {isAdmin && (
        <Card className="space-y-2">
          <h2 className="text-lg font-bold text-alert">{M.t35 /* 削除 */}</h2>
          <p className="text-sm">{M.t36 /* この方の情報・履歴・記録をこの端末から消します。… */}</p>
          <Button
            variant="danger"
            onClick={async () => {
              if (!window.confirm(fmt(M.t37 /* {0}さんの情報をすべて削除します。元に戻せませ… */, p.callName))) return;
              const r = await store.deletePatient(id);
              await store.audit.append(user!.id, 'patient-delete', id, r.keptLocked ? `kept ${r.keptLocked}` : undefined);
              nav('/patients');
            }}
          >
            {M.t38 /* この方を削除する */}</Button>
        </Card>
      )}
    </Page>
  );
}

function CarePoints({ patientId, points, onChange, suggestions }: { patientId: string; points: CarePointRec[]; onChange: () => void; suggestions: ReturnType<typeof suggestCarePoints> }) {
  const { user } = useApp();
  const [kind, setKind] = useState<CarePointRec['kind']>('likes');
  const [text, setText] = useState('');
  const directApprove = user?.role !== 'family';
  async function add(content: string, k: CarePointRec['kind'], source: CarePointRec['source'], categoryIds?: string[]) {
    await store.carePoints.put({
      id: newId(),
      patientId,
      kind: k,
      content,
      categoryIds,
      status: directApprove ? 'approved' : 'pending',
      proposedBy: user!.id,
      approvedBy: directApprove ? user!.id : undefined,
      source,
      createdAt: Date.now(),
    });
    onChange();
  }
  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-bold">{M.t39 /* 心のツボ */}</h2>
      {(['likes', 'avoid', 'effective'] as const).map((k) => {
        const list = points.filter((x) => x.kind === k);
        return (
          <div key={k}>
            <h3 className="text-sm font-bold">{KIND_LABEL[k]}</h3>
            {list.length === 0 ? (
              <p className="text-sm text-ink/75 dark:text-white/75">{M.t40 /* まだありません */}</p>
            ) : (
              <ul className="flex flex-wrap gap-2 py-1">
                {list.map((x) => (
                  <li key={x.id} className="flex items-center gap-1 rounded-full bg-brand-soft px-3 py-1 text-sm dark:bg-white/10">
                    {x.content}
                    {x.status === 'pending' && <span className="text-xs text-amber-700">（{t.common.pending}）</span>}
                    {x.status === 'pending' && can(user, 'approve') && (
                      <button type="button" className="ml-1 font-bold text-brand underline" onClick={() => void store.carePoints.put({ ...x, status: 'approved', approvedBy: user!.id }).then(onChange)}>
                        {t.common.approve}
                      </button>
                    )}
                    <button type="button" aria-label={fmt(M.t41 /* {0}を削除 */, x.content)} className="ml-1 px-1 text-ink/75" onClick={() => void store.carePoints.delete(x.id).then(onChange)}>
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) void add(text.trim(), kind, 'manual').then(() => setText(''));
        }}
      >
        <div className="w-44">
          <Select label={M.t42 /* 種類 */} value={kind} onChange={setKind} options={(['likes', 'avoid', 'effective'] as const).map((k) => ({ value: k, label: KIND_LABEL[k] }))} />
        </div>
        <div className="min-w-48 flex-1">
          <Field label={M.t43 /* 内容 */} placeholder={M.t44 /* 例：畑仕事、演歌、信州の林檎 */} value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <Button type="submit" variant="primary">
          {t.common.add}
        </Button>
      </form>
      {suggestions.length > 0 && (
        <div className="rounded-xl bg-amber-50 p-3 dark:bg-amber-950/40">
          <h3 className="text-sm font-bold">{M.t45 /* 提案：「落ち着いた」が続いた声かけ */}</h3>
          <ul className="mt-1 space-y-1">
            {suggestions.slice(0, 5).map((s) => (
              <li key={s.templateId} className="flex items-center gap-2 text-sm">
                <span className="flex-1">
                  「{s.content}」<span className="text-xs">（{s.used}{M.t46 /* 回中 */}{s.calm}{M.t47 /* 回 落ち着いた） */}</span>
                </span>
                <Button size="sm" onClick={() => void add(s.content, 'effective', 'suggestion', s.categoryIds)}>
                  {M.t48 /* 登録する */}</Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function OwnTemplates({ patientId, templates, onChange }: { patientId: string; templates: PatientTemplateRec[]; onChange: () => void }) {
  const { user, content } = useApp();
  const [text, setText] = useState('');
  const [type, setType] = useState<ResponseType>('redirect');
  const [cats, setCats] = useState<string[]>([]);
  const findings = text.trim() ? lintUtteranceText(text.trim()) : [];
  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-bold">{M.t49 /* この方のための声かけ（患者専用の定型文） */}</h2>
      <p className="text-sm text-ink/70 dark:text-white/70">{M.t50 /* 応対のルール（否定しない・命令しない・なりすまさ… */}</p>
      {templates.length === 0 ? (
        <Empty>{M.t40 /* まだありません */}</Empty>
      ) : (
        <ul className="divide-y divide-black/5 dark:divide-white/10">
          {templates.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="flex-1">
                「{x.text}」<span className="text-xs">（{RESPONSE_TYPE_LABEL[x.type]}・{x.status === 'approved' ? M.t51 /* 承認済み */ : x.status === 'pending' ? t.common.pending : M.t52 /* 見送り */}）</span>
              </span>
              {x.status === 'pending' && can(user, 'approve') && (
                <>
                  <Button size="sm" variant="primary" onClick={() => void store.patientTemplates.put({ ...x, status: 'approved', approvedBy: user!.id }).then(() => store.audit.append(user!.id, 'approve', x.id)).then(onChange)}>
                    {t.common.approve}
                  </Button>
                  <Button size="sm" onClick={() => void store.patientTemplates.put({ ...x, status: 'rejected' }).then(onChange)}>
                    {t.common.reject}
                  </Button>
                </>
              )}
              <Button size="sm" variant="ghost" onClick={() => void store.patientTemplates.delete(x.id).then(onChange)}>
                {t.common.delete}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <TextArea label={M.t53 /* 声かけの文 */} value={text} onChange={setText} rows={2} placeholder={M.t54 /* 例：畑のナス、今年もよく実りましたね */} />
      {findings.length > 0 && (
        <ul className="space-y-1 text-sm">
          {findings.map((f, i) => (
            <li key={i} className={f.severity === 'error' ? 'text-alert' : 'text-amber-800 dark:text-amber-300'}>
              {f.severity === 'error' ? '✕ ' : '△ '}
              {f.message}
              {f.match ? `：「${f.match}」` : ''}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {RESPONSE_TYPES.map((r) => (
          <Chip key={r} selected={type === r} onClick={() => setType(r)}>
            {RESPONSE_TYPE_LABEL[r]}
          </Chip>
        ))}
      </div>
      <details>
        <summary className="cursor-pointer text-sm font-bold">{M.t55 /* 使う場面（ */}{cats.length ? cats.length + M.t56 /* 件 */ : M.t57 /* すべて */}）</summary>
        <div className="mt-2 flex flex-wrap gap-2">
          {content?.bundle.categories
            .filter((c) => !c.emergency)
            .map((c) => (
              <Chip key={c.id} selected={cats.includes(c.id)} onClick={() => setCats(cats.includes(c.id) ? cats.filter((x) => x !== c.id) : [...cats, c.id])}>
                {c.displayName}
              </Chip>
            ))}
        </div>
      </details>
      <Button
        variant="primary"
        disabled={!text.trim() || hasErrors(findings)}
        onClick={async () => {
          await store.patientTemplates.put({
            id: `P-${newId()}`,
            patientId,
            text: text.trim(),
            type,
            categoryIds: cats.length ? cats : ['COMMON'],
            status: user?.role === 'admin' ? 'approved' : 'pending',
            createdBy: user!.id,
            approvedBy: user?.role === 'admin' ? user.id : undefined,
            createdAt: Date.now(),
          });
          setText('');
          setCats([]);
          onChange();
        }}
      >
        {user?.role === 'admin' ? M.t58 /* 追加する（承認済み） */ : M.t59 /* 承認を依頼する */}
      </Button>
    </Card>
  );
}
