import { useState } from 'react';
import { Button } from './kit';
import { pinPadText as M } from '../messages/screens/pinPad';

/** PIN の入力（大きなボタン。キーボードの数字も使える） */
export function PinPad({ onSubmit, busy, label, minLength = 6 }: { onSubmit: (pin: string) => void; busy?: boolean; label: string; minLength?: number }) {
  const [pin, setPin] = useState('');
  const press = (d: string) => setPin((p) => (p.length < 12 ? p + d : p));
  return (
    <form
      className="mx-auto w-full max-w-xs"
      onSubmit={(e) => {
        e.preventDefault();
        if (pin.length >= minLength) {
          onSubmit(pin);
          setPin('');
        }
      }}
    >
      <label className="block text-center text-sm font-bold">
        {label}
        <input
          type="password"
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/gu, '').slice(0, 12))}
          className="mt-2 h-14 w-full rounded-xl border-2 border-black/15 bg-white text-center text-3xl tracking-[0.4em] dark:border-white/20 dark:bg-[#121816]"
          aria-describedby="pin-help"
        />
      </label>
      <p id="pin-help" className="sr-only">
        {minLength}{M.t01 /* 桁以上の数字 */}</p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <Button key={d} size="lg" onClick={() => press(d)}>
            {d}
          </Button>
        ))}
        <Button size="lg" variant="ghost" onClick={() => setPin((p) => p.slice(0, -1))} aria-label={M.t02 /* 1文字消す */}>
          ⌫
        </Button>
        <Button size="lg" onClick={() => press('0')}>
          0
        </Button>
        <Button size="lg" variant="primary" type="submit" disabled={busy || pin.length < minLength} aria-label={M.t03 /* 決定 */}>
          ✓
        </Button>
      </div>
    </form>
  );
}
