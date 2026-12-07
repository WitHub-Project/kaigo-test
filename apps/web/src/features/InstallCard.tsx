import { useState } from 'react';
import { installGuideKey, type InstallGuideKey } from '../lib/install-guide';
import { promptInstall, useInstall } from '../lib/install';
import { Button, Card } from '../ui/kit';
import { installCardText as M, installSteps, SHARE_ICON } from '../messages/screens/installCard';

/** iPhone・iPad の共有ボタンの形（四角と上向きの矢印）。外から画像を取らないよう、ここで描く（P12-02） */
export function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" width="1.25em" height="1.25em" className="inline-block align-[-0.25em]" aria-hidden fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M8.5 9.5H6.5a1.5 1.5 0 0 0-1.5 1.5v9a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5v-9a1.5 1.5 0 0 0-1.5-1.5h-2" />
      <path d="M12 15V2.5M8.5 6 12 2.5 15.5 6" />
    </svg>
  );
}

/** 手順の文の「{share}」を共有ボタンの絵に置きかえる */
function StepText({ text }: { text: string }) {
  const parts = text.split(SHARE_ICON);
  return (
    <>
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 && <ShareIcon />}
          {p}
        </span>
      ))}
    </>
  );
}

function Steps({ k }: { k: InstallGuideKey }) {
  return (
    <div>
      <p className="mb-1 text-sm font-bold">{installSteps[k].label}</p>
      <ol className="list-decimal space-y-1 pl-6 text-sm">
        {installSteps[k].steps.map((s) => (
          <li key={s}>
            <StepText text={s} />
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * アプリとして入れると、全画面で開け、通信がなくても起動しやすい（P7-01・P11-04）。
 * 手順は「▷ 端末での手順」を押したときだけ出し、閉じられる（P12-02）
 */
export function InstallCard() {
  const { event, installed } = useInstall();
  const [open, setOpen] = useState(false);
  if (installed) return null;
  const key = installGuideKey({ userAgent: navigator.userAgent, platform: navigator.platform, maxTouchPoints: navigator.maxTouchPoints });
  const others = (Object.keys(installSteps) as InstallGuideKey[]).filter((k) => k !== key && k !== 'other');
  return (
    <Card className="space-y-3">
      <h2 className="font-bold">📲 {M.title}</h2>
      <p className="text-sm">{M.lead}</p>
      {event && (
        <Button variant="primary" onClick={() => void promptInstall()}>
          {M.t02 /* アプリとして入れる */}
        </Button>
      )}
      <button
        type="button"
        className="flex min-h-12 items-center gap-2 text-left font-bold text-brand underline-offset-4 hover:underline dark:text-[#9fd1bf]"
        aria-expanded={open}
        aria-controls="install-steps"
        onClick={() => setOpen(!open)}
      >
        <span aria-hidden>{open ? '▽' : '▷'}</span>
        {M.stepsToggle}
      </button>
      {open && (
        <div id="install-steps" className="space-y-4">
          <Steps k={key} />
          {others.length > 0 && (
            <div className="space-y-3 border-t border-black/10 pt-3 dark:border-white/10">
              <p className="text-sm font-bold">{M.otherDevices}</p>
              {others.map((k) => (
                <Steps key={k} k={k} />
              ))}
            </div>
          )}
          <Button size="sm" onClick={() => setOpen(false)}>
            {M.close}
          </Button>
        </div>
      )}
    </Card>
  );
}
