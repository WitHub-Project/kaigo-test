import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { INTENSITY_LABEL, OUTCOME_LABEL, type Outcome } from '@yorisoi/shared';
import { ai } from '../../ai/client';
import { alertStopped, Listener } from '../../ai/listening';
import type { CaptureMode, SpeechEvent } from '../../ai/types';
import { newId, store } from '../../app/services';
import { useApp } from '../../app/state';
import type { AdviceLogRec } from '../../db/types';
import { can } from '../../lib/permissions';
import { t } from '../../messages/ja';
import { Banner, Button, Card, Chip, Modal } from '../../ui/kit';
import { ConsultPanel } from '../consult/ConsultPanel';
import { EmergencyAlert } from './Emergency';
import { AdvicePanel, categoryName, SelectionCard } from './parts';
import { useSession } from './session';
import { supportText as M } from '../../messages/screens/support';
import { fmt } from '../../messages/ja';

type SpeechState = 'off' | 'loading' | 'on' | 'missing' | 'denied' | 'error';

/** 押している間だけ、またはタップで切り替える（設定 F-12） */
function HoldButton({
  hold,
  active,
  onStart,
  onEnd,
  children,
  className = '',
}: {
  hold: boolean;
  active: boolean;
  onStart: () => void;
  onEnd: () => void;
  children: ReactNode;
  className?: string;
}) {
  const down = useRef(false);
  const end = () => {
    if (!down.current) return;
    down.current = false;
    onEnd();
  };
  return (
    <button
      type="button"
      aria-pressed={active}
      className={`min-h-20 flex-1 select-none rounded-2xl px-2 text-lg font-bold text-white touch-none ${active ? 'ring-4 ring-white/80 brightness-110' : 'opacity-90'} ${className}`}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (!hold) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        down.current = true;
        onStart();
      }}
      onPointerUp={hold ? end : undefined}
      onPointerCancel={hold ? end : undefined}
      onClick={() => {
        if (hold) return;
        if (active) onEnd();
        else onStart();
      }}
      onKeyDown={(e) => {
        if (hold && (e.key === ' ' || e.key === 'Enter') && !down.current) {
          e.preventDefault();
          down.current = true;
          onStart();
        }
      }}
      onKeyUp={(e) => {
        if (hold && (e.key === ' ' || e.key === 'Enter')) end();
      }}
    >
      {children}
    </button>
  );
}

export function Support({ quick: quickInitial = false }: { quick?: boolean }) {
  const nav = useNavigate();
  const { user, patientId, content, settings, models, loadModels, setBusy } = useApp();
  const s = useSession();
  const [ready, setReady] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [speech, setSpeech] = useState<SpeechState>('off');
  const [mode, setModeUi] = useState<CaptureMode>('patient');
  const [level, setLevel] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [quietStreak, setQuietStreak] = useState(0);
  const [text, setText] = useState('');
  const [nonverbal, setNonverbal] = useState<string[]>([]);
  const [voice, setVoice] = useState<'calm' | 'strong' | undefined>();
  const [notice, setNotice] = useState<string | null>(null);
  const [quick, setQuick] = useState(quickInitial);
  const [consult, setConsult] = useState<{ open: boolean; text: string; kind: 'voice' | 'keyword' }>({ open: false, text: '', kind: 'keyword' });
  const [rating, setRating] = useState(false);
  const [micHelpDismissed, setMicHelpDismissed] = useState(false);
  const listener = useRef<Listener | null>(null);
  const mounted = useRef(false);
  const live = useRef({ nonverbal, voice });
  live.current = { nonverbal, voice };
  const adviceLog = useRef<AdviceLogRec | null>(null);

  // 開始：患者を確かめ、セッションを作り、聞き取りを始める
  useEffect(() => {
    let alive = true;
    mounted.current = true;
    void (async () => {
      if (!patientId || !user || !content) return setBlocked(t.home.noPatient);
      const p = await store.patients.get(patientId);
      if (!alive) return;
      if (!p || p.status !== 'active' || !can(user, 'support', p.id)) return setBlocked(M.t01 /* この方は聞き取りの対象ではありません（「有効」の… */);
      await s.start(p, user, content.bundle);
      if (!alive) return;
      setBusy(true);
      setReady(true);
      if (!quickInitial) await startListening();
    })();
    return () => {
      alive = false;
      mounted.current = false;
      void listener.current?.stop();
      listener.current = null;
      setBusy(false);
      if (useSession.getState().session) void useSession.getState().end(null);
    };
    // 最初の1回だけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function startListening() {
    if (listener.current?.active) return;
    if (models.speech.state !== 'ready') {
      setSpeech('missing');
      return;
    }
    setSpeech('loading');
    if (!(await loadModels('speech'))) {
      setSpeech('missing');
      return;
    }
    const l = new Listener();
    try {
      await l.start({
        deviceId: settings.micDeviceId,
        endSilenceMs: settings.endSilenceMs,
        onEvent: (e) => void onEvent(e),
        onStopped: (reason) => {
          alertStopped();
          setSpeech('off');
          setNotice(reason === 'hidden' ? t.support.stopped : M.t02 /* マイクが止まりました。もう一度「聞き取り開始」を… */);
        },
      });
      if (!mounted.current) {
        await l.stop();
        return;
      }
      listener.current = l;
      setSpeech('on');
    } catch (e) {
      await l.stop().catch(() => undefined);
      const denied = e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
      setSpeech(denied ? 'denied' : 'error');
      setNotice(denied ? M.t03 /* マイクの使用が許可されていません。ブラウザの設定… */ : fmt(M.t04 /* マイクを使えませんでした：{0} */, String(e)));
    }
  }

  async function onEvent(e: SpeechEvent) {
    const st = useSession.getState();
    switch (e.type) {
      case 'level': {
        setLevel(e.rms);
        setSpeaking(e.speaking);
        const quiet = settings.quietLevel ?? 0.006;
        if (e.speaking) setQuietStreak((n) => (e.rms < quiet ? n + 1 : 0));
        break;
      }
      case 'transcript': {
        const { nonverbal: nv, voice: vo } = live.current;
        if (e.mode === 'consult') {
          setConsult({ open: true, text: e.text, kind: 'voice' });
        } else if (e.mode === 'assist') {
          const r = await ai().rephrase(e.text);
          await st.submit({ text: r.text, method: 'assist', asrConfidence: e.confidence, emotionHints: r.emotionIds, nonverbal: nv, voice: vo, soundEvents: e.sounds });
        } else {
          await st.submit({ text: e.text, method: 'direct', asrConfidence: e.confidence, nonverbal: nv, voice: vo, soundEvents: e.sounds });
        }
        break;
      }
      case 'sound': {
        // 叫び声・ドアの音は、言葉がなくても安全チェックにかける
        if (e.sounds.some((x) => x === 'scream' || x === 'door')) {
          const r = await ai().safety('', { soundEvents: e.sounds, nonverbal: live.current.nonverbal });
          if (r.risk !== 'none') st.soundAlert(r.risk, []);
        }
        break;
      }
      case 'error':
        setNotice(e.message);
        break;
      default:
        break;
    }
  }

  async function holdStart(m: CaptureMode) {
    setModeUi(m);
    await listener.current?.setMode(m);
  }
  async function holdEnd() {
    await listener.current?.flush();
    setModeUi('patient');
    await listener.current?.setMode('patient');
  }

  async function logAdvice(patch: Partial<Pick<AdviceLogRec, 'opened' | 'checked' | 'helpful'>>) {
    const a = s.turn?.output.advice;
    if (!a || !s.session) return;
    const cur = adviceLog.current?.caseId === a.advice.id && adviceLog.current.sessionId === s.session.id ? adviceLog.current : null;
    const rec: AdviceLogRec = {
      id: cur?.id ?? newId(),
      sessionId: s.session.id,
      patientId: s.session.patientId,
      caseId: a.advice.id,
      at: cur?.at ?? Date.now(),
      opened: cur?.opened ?? false,
      checked: cur?.checked ?? [],
      consultShown: a.consult.length > 0,
      ...patch,
    };
    adviceLog.current = rec;
    await store.adviceLogs.put(rec);
  }

  async function finish(outcome: Outcome | null) {
    await listener.current?.stop();
    listener.current = null;
    await s.end(outcome);
    setBusy(false);
    nav('/');
  }

  // キーボード（P6-18）：Space の長押しで「話す」、A の長押しで「アシスト」、1〜3で「この声かけを使う」、Shift+1〜3で「次の候補」
  const holdKey = useRef<string | null>(null);
  useEffect(() => {
    const typing = (e: KeyboardEvent) => (e.target as HTMLElement).closest('input, textarea, select, dialog, button') !== null;
    const onKey = (e: KeyboardEvent) => {
      if (typing(e)) return;
      if ((e.code === 'Space' || e.code === 'KeyA') && listener.current?.active) {
        e.preventDefault();
        if (!e.repeat && !holdKey.current) {
          holdKey.current = e.code;
          void holdStart(e.code === 'Space' ? 'caregiver' : 'assist');
        }
        return;
      }
      const n = Number(e.code.replace('Digit', ''));
      if (n >= 1 && n <= 3) {
        e.preventDefault();
        if (e.shiftKey) useSession.getState().swap(n);
        else void useSession.getState().use(n);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (holdKey.current && e.code === holdKey.current) {
        holdKey.current = null;
        void holdEnd();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
    };
    // holdStart・holdEnd は ref だけを使う
  }, []);

  if (blocked) {
    return (
      <main className="mx-auto max-w-3xl space-y-4 p-4">
        <Banner tone="warn">{blocked}</Banner>
        <Button onClick={() => nav('/patients')}>{t.home.choosePatient}</Button>
      </main>
    );
  }
  if (!ready || !content || !s.patient) return <main className="p-6">{t.common.loading}</main>;

  const c = content.bundle;
  const turn = s.turn;
  const out = turn?.output;
  const lowConfidence = out && !turn.categoryCorrected && out.fallback !== 'asr' && (!out.category || out.category.confidence < c.scoring.minCategoryConfidence) && out.topCategories.length > 0;
  const micWeak = !micHelpDismissed && speech === 'on' && (s.lowAsrStreak >= 2 || quietStreak >= 40);
  const statusText =
    speech !== 'on' ? '' : mode === 'caregiver' ? t.support.talking : mode === 'assist' ? t.support.assisting : mode === 'consult' ? t.support.consulting : t.support.listening;

  return (
    <div className="min-h-dvh pb-40">
      <header className="no-print sticky top-0 z-10 flex min-h-14 items-center gap-2 border-b border-black/10 bg-paper/95 px-3 backdrop-blur dark:border-white/10 dark:bg-[#121816]/95">
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-bold">{s.patient.callName}{M.t05 /* さん */}</p>
          {speech === 'on' && (
            <p className="flex items-center gap-2 text-xs" role="status" aria-live="polite">
              <span className={`inline-block size-2.5 rounded-full ${speaking ? 'bg-red-600' : 'bg-green-600'}`} aria-hidden />
              {statusText}
              <span className="inline-block h-1.5 w-20 overflow-hidden rounded bg-black/10 dark:bg-white/10" aria-hidden>
                <span className="block h-full bg-brand" style={{ width: `${Math.min(100, Math.round(Math.sqrt(level) * 300))}%` }} />
              </span>
            </p>
          )}
        </div>
        {speech !== 'on' && speech !== 'loading' && !quick && (
          <Button size="sm" variant="primary" className="whitespace-nowrap" onClick={() => void startListening()} aria-label={t.home.start}>
            {M.t06 /* 🎙️ 開始 */}</Button>
        )}
        <Button size="sm" variant="secondary" className="whitespace-nowrap" onClick={() => setQuick(!quick)} aria-label={quick ? M.t07 /* 声で入力する */ : t.support.toQuick}>
          {quick ? M.t08 /* 🎙️ 声 */ : M.t09 /* 👆 クイック */}
        </Button>
        <Button size="sm" variant="danger" className="whitespace-nowrap" onClick={() => setRating(true)}>
          {t.support.end}
        </Button>
      </header>

      {s.alert && <EmergencyAlert alert={s.alert} onResolve={(r) => void s.resolveAlert(r)} />}

      <main className="mx-auto max-w-3xl space-y-4 p-4">
        {speech === 'loading' && <Banner>{t.support.loadingSpeech}</Banner>}
        {speech === 'missing' && !quick && (
          <Banner tone="warn">
            {t.support.modelsMissing}{' '}
            <button type="button" className="font-bold underline" onClick={() => nav('/settings')}>
              {M.t10 /* 設定を開く */}</button>
          </Banner>
        )}
        {notice && (
          <Banner tone="warn">
            {notice}{' '}
            <button type="button" className="underline" onClick={() => setNotice(null)}>
              {t.common.close}
            </button>
          </Banner>
        )}
        {micWeak && (
          <Banner tone="warn">
            <p className="font-bold">{t.support.micWeak}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" onClick={() => setMicHelpDismissed(true)}>
                {t.support.micCloser}
              </Button>
              <Button size="sm" onClick={() => setMicHelpDismissed(true)}>
                {t.support.toAssist}{M.t11 /* （復唱ボタン） */}</Button>
              <Button size="sm" onClick={() => (setQuick(true), setMicHelpDismissed(true))}>
                {t.support.toQuick}
              </Button>
            </div>
          </Banner>
        )}

        {quick && (
          <Card>
            <h2 className="mb-2 font-bold">{t.home.quick}{M.t12 /* ：近いものを選んでください */}</h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {settings.quickButtons.map((b) => (
                <Button
                  key={b.categoryId + b.label}
                  size="lg"
                  className="!text-base"
                  disabled={s.busy}
                  onClick={() => void s.submit({ text: '', method: 'quick', categoryOverride: b.categoryId, nonverbal, voice }, b.label)}
                >
                  {b.label}
                </Button>
              ))}
            </div>
          </Card>
        )}

        {out && (
          <Card>
            <p className="text-sm text-ink/75 dark:text-white/75">
              {turn.input.method === 'quick' ? M.t13 /* クイック入力 */ : turn.input.method === 'assist' ? M.t14 /* 復唱から */ : M.t15 /* 聞き取った言葉 */}
            </p>
            {out.utterance && <p className="text-xl">「{out.utterance}」</p>}
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <span className="rounded-full bg-brand-soft px-3 py-1 font-bold dark:bg-white/10">{categoryName(c, out.category?.id)}</span>
              <span className="rounded-full bg-black/5 px-3 py-1 dark:bg-white/10">
                {M.t16 /* 気持ち： */}{c.emotions.find((e) => e.id === out.emotion.id)?.displayName}（{INTENSITY_LABEL[out.emotion.intensity]}）
              </span>
              {out.repeatCount >= 2 && <span className="rounded-full bg-black/5 px-3 py-1 dark:bg-white/10">{out.repeatCount}{M.t17 /* 回目 */}</span>}
              <Button size="sm" variant="ghost" onClick={() => void s.caregiverFix()}>
                {t.support.caregiverFix}
              </Button>
            </div>
            {lowConfidence && (
              <div className="mt-3 rounded-xl bg-amber-50 p-3 dark:bg-amber-950/40">
                <p className="mb-2 text-sm font-bold">{t.support.lowConfidence}</p>
                <div className="flex flex-wrap gap-2">
                  {out.topCategories.map((g) => (
                    <Chip key={g.id} onClick={() => void s.redo({ categoryOverride: g.id })}>
                      {categoryName(c, g.id)}
                    </Chip>
                  ))}
                </div>
              </div>
            )}
            <details className="mt-2">
              <summary className="cursor-pointer text-sm">{t.support.categoryFix}</summary>
              <div className="mt-2 flex flex-wrap gap-2">
                {c.categories
                  .filter((x) => !x.emergency)
                  .map((x) => (
                    <Chip key={x.id} selected={out.category?.id === x.id} onClick={() => void s.redo({ categoryOverride: x.id })}>
                      {x.displayName}
                    </Chip>
                  ))}
              </div>
            </details>
          </Card>
        )}

        {out?.hint && (
          <p className="rounded-xl bg-brand-soft px-4 py-2 text-sm dark:bg-white/10">
            💡 {t.support.hint}：{out.hint.content}
          </p>
        )}

        {turn && (
          <section aria-label={M.t18 /* 声かけの候補 */} className="space-y-3" aria-busy={s.busy}>
            {turn.selections.map((sel) => (
              <SelectionCard
                key={sel.rank}
                sel={sel}
                content={c}
                used={turn.used === sel.templateId}
                onUse={() => void s.use(sel.rank)}
                onSwap={() => s.swap(sel.rank)}
                disabled={s.busy}
              />
            ))}
          </section>
        )}

        {out?.advice && turn && <AdvicePanel key={turn.selectionId + out.advice.advice.id} sel={out.advice} content={c} onLog={(p) => void logAdvice(p)} />}

        {!turn && !quick && speech === 'on' && <p className="py-8 text-center text-xl text-ink/75 dark:text-white/75">{t.support.listening}…</p>}

        <Card>
          <details>
            <summary className="cursor-pointer font-bold">{M.t19 /* 表情・様子（ */}{nonverbal.length ? fmt(M.t20 /* {0}件 */, nonverbal.length) : M.t21 /* なし */}）</summary>
            {(['face', 'behavior'] as const).map((g) => (
              <div key={g} className="mt-2 flex flex-wrap gap-2">
                {c.nonverbal
                  .filter((n) => n.group === g)
                  .map((n) => (
                    <Chip
                      key={n.id}
                      selected={nonverbal.includes(n.id)}
                      onClick={() => {
                        const next = nonverbal.includes(n.id) ? nonverbal.filter((x) => x !== n.id) : [...nonverbal, n.id];
                        setNonverbal(next);
                        if (turn) void s.redo({ nonverbal: next });
                      }}
                    >
                      {n.label}
                    </Chip>
                  ))}
              </div>
            ))}
            <div className="mt-3 flex items-center gap-2">
              <span className="text-sm font-bold">{t.support.voiceStrength}</span>
              {(['calm', 'strong'] as const).map((v) => (
                <Chip
                  key={v}
                  selected={voice === v}
                  onClick={() => {
                    const next = voice === v ? undefined : v;
                    setVoice(next);
                    if (turn) void s.redo({ voice: next });
                  }}
                >
                  {v === 'calm' ? t.support.calm : t.support.strong}
                </Chip>
              ))}
            </div>
          </details>
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!text.trim()) return;
              void s.submit({ text: text.trim(), method: 'direct', nonverbal, voice });
              setText('');
            }}
          >
            <label className="flex-1">
              <span className="sr-only">{t.support.textInput}</span>
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={M.t22 /* ご本人の言葉を文字で入力 */}
                className="min-h-12 w-full rounded-xl border-2 border-black/15 bg-white px-3 dark:border-white/20 dark:bg-[#121816]"
              />
            </label>
            <Button type="submit" variant="primary" disabled={s.busy || !text.trim()}>
              {t.support.send}
            </Button>
          </form>
        </Card>
      </main>

      {speech === 'on' && (
        <nav className="no-print fixed inset-x-0 bottom-0 z-10 flex gap-2 bg-paper/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-2px_8px_rgba(0,0,0,0.08)] dark:bg-[#121816]/95" aria-label={M.t23 /* 話す人の切り替え */}>
          <HoldButton hold={settings.talkMode === 'hold'} active={mode === 'caregiver'} onStart={() => void holdStart('caregiver')} onEnd={() => void holdEnd()} className="bg-caregiver">
            🗣️ {t.support.talk}
          </HoldButton>
          <HoldButton hold={settings.assistMode === 'hold'} active={mode === 'assist'} onStart={() => void holdStart('assist')} onEnd={() => void holdEnd()} className="bg-assist">
            🔁 {t.support.assist}
          </HoldButton>
          <HoldButton hold active={mode === 'consult'} onStart={() => void holdStart('consult')} onEnd={() => void holdEnd()} className="bg-brand">
            💬 {t.support.consult}
          </HoldButton>
        </nav>
      )}

      <Modal open={consult.open} onClose={() => setConsult({ ...consult, open: false })} title={M.t24 /* こんな時どうする？ */} wide>
        <ConsultPanel key={consult.text} initialText={consult.text} ctx={s.ctx} inputKind={consult.kind} />
      </Modal>

      <Modal open={rating} onClose={() => setRating(false)} title={t.support.rateTitle}>
        <div className="grid gap-3">
          {(['calm', 'unchanged', 'worse'] as const).map((o) => (
            <Button key={o} size="lg" variant={o === 'calm' ? 'primary' : 'secondary'} onClick={() => void finish(o)}>
              {o === 'calm' ? '😌' : o === 'unchanged' ? '😐' : '😣'} {OUTCOME_LABEL[o]}
            </Button>
          ))}
          <Button variant="ghost" onClick={() => void finish(null)}>
            {M.t25 /* 評価せずに終える */}</Button>
        </div>
      </Modal>
    </div>
  );
}
