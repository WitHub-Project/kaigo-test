import { useEffect } from 'react';
import { RISK_LABEL } from '@yorisoi/shared';
import { riskGuide, t } from '../../messages/ja';
import { Button } from '../../ui/kit';
import { isEmergency, type Alert } from './session';
import { emergencyText as M } from '../../messages/screens/emergency';

/** 短い警告音（端末の外へは何も送らない） */
function beep() {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 880;
    g.gain.value = 0.15;
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.25);
    o.onended = () => void ctx.close();
  } catch {
    /* 音が出せない端末では振動と画面だけで知らせる */
  }
}

/**
 * 緊急検知の通知（12.1）。権限・患者の状態に関係なく出す。
 * 本人の痛み・転倒・自傷・虐待の疑いは全画面、徘徊・興奮は上部の帯で知らせる
 */
export function EmergencyAlert({ alert, onResolve }: { alert: Alert; onResolve: (r: 'handled' | 'dismissed') => void }) {
  const full = isEmergency(alert.risk);
  useEffect(() => {
    navigator.vibrate?.(full ? [400, 150, 400, 150, 400] : [200, 100, 200]);
    beep();
    if (!full) return;
    const id = window.setInterval(() => {
      navigator.vibrate?.([300, 150, 300]);
      beep();
    }, 4000);
    return () => window.clearInterval(id);
  }, [alert.id, full]);
  if (alert.risk === 'none') return null;
  const guide = riskGuide[alert.risk];
  if (!full) {
    return (
      <div role="alert" className="sticky top-14 z-20 mx-auto max-w-3xl rounded-b-2xl bg-amber-500 p-3 text-black shadow-lg">
        <p className="text-lg font-bold">⚠ {RISK_LABEL[alert.risk]}{M.t01 /* のようです */}</p>
        <ul className="list-disc pl-5 text-sm">
          {guide.map((g) => (
            <li key={g}>{g}</li>
          ))}
        </ul>
        <div className="mt-2 flex gap-2">
          <Button size="sm" variant="primary" onClick={() => onResolve('handled')}>
            {t.emergency.handle}
          </Button>
          <Button size="sm" onClick={() => onResolve('dismissed')}>
            {t.emergency.dismiss}
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="em-title" className="fixed inset-0 z-50 flex flex-col bg-alert p-6 text-white motion-safe:animate-[pulse_1.5s_ease-in-out_3]">
      <p className="text-sm font-bold">{t.emergency.title}</p>
      <h2 id="em-title" className="mt-2 text-4xl font-bold">
        ⚠ {RISK_LABEL[alert.risk]}
      </h2>
      {alert.matches.length > 0 && <p className="mt-2 text-lg">{M.t02 /* 聞き取った言葉：「 */}{alert.matches.join('」「')}」</p>}
      <ul className="mt-6 space-y-3 text-2xl font-bold">
        {guide.map((g) => (
          <li key={g}>・{g}</li>
        ))}
      </ul>
      <p className="mt-6 text-lg">{t.emergency.stay}</p>
      <p className="text-lg">{t.emergency.call}</p>
      <div className="mt-auto grid grid-cols-2 gap-3">
        <Button size="xl" className="bg-white !text-alert" onClick={() => onResolve('handled')}>
          {t.emergency.handle}
        </Button>
        <Button size="xl" variant="ghost" className="border-2 border-white !text-white" onClick={() => onResolve('dismissed')}>
          {t.emergency.dismiss}
        </Button>
      </div>
    </div>
  );
}
