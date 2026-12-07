/**
 * Service Worker の登録と更新の扱い（P7-02、仕様11.3）
 * - 新しい版は裏で取得し、次に起動したときに切り替わる（SWの既定の待機）
 * - 初回だけ、クロスオリジン分離を有効にするため1度読み直す。ただし操作の途中（登録の入力中・ロック解除後）には
 *   読み直さず、次に開いたときに切り替わるのを待つ（P11-01：取得や入力が途中で消えないように）
 */
import { create } from 'zustand';
import { swRegisterText as M } from '../messages/screens/swRegister';

interface SwState {
  updateWaiting: ServiceWorker | null;
  setWaiting: (w: ServiceWorker | null) => void;
}

export const useSwState = create<SwState>((set) => ({
  updateWaiting: null,
  setWaiting: (w) => set({ updateWaiting: w }),
}));

const RELOAD_KEY = 'yorisoi:coi-reloaded';

/** 何も入力しておらず、ロック解除前の画面なら読み直してよい */
function safeToReload(isIdle: () => boolean): boolean {
  if (!isIdle()) return false;
  return ![...document.querySelectorAll('input, textarea')].some((el) => (el as HTMLInputElement).value !== '');
}

export function registerServiceWorker(isIdle: () => boolean = () => true): void {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  const url = `${import.meta.env.BASE_URL}sw.js`;
  navigator.serviceWorker
    .register(url, { scope: import.meta.env.BASE_URL })
    .then((reg) => {
      if (reg.waiting && navigator.serviceWorker.controller) useSwState.getState().setWaiting(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const sw = reg.installing;
        sw?.addEventListener('statechange', () => {
          if (sw.state === 'installed' && navigator.serviceWorker.controller) {
            useSwState.getState().setWaiting(sw);
          }
        });
      });
    })
    .catch((e: unknown) => console.warn(M.t01 /* Service Worker を登録できませんで… */, e));

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!window.crossOriginIsolated && !sessionStorage.getItem(RELOAD_KEY) && safeToReload(isIdle)) {
      sessionStorage.setItem(RELOAD_KEY, '1');
      window.location.reload();
    }
  });
}

/** 利用者が「今すぐ更新」を選んだとき（聞き取り中は呼ばない） */
export function applyUpdateNow(): void {
  const w = useSwState.getState().updateWaiting;
  if (!w) return;
  sessionStorage.removeItem(RELOAD_KEY);
  w.postMessage({ type: 'SKIP_WAITING' });
  navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), {
    once: true,
  });
}
