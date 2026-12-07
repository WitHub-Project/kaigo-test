import { capabilitiesText as M } from '../messages/screens/capabilities';
/**
 * 動作環境の判定（P1-02・P6-02、仕様13章）：使える方式を自動で選び、結果を設定画面に表示する
 */
export interface Capability {
  id: string;
  label: string;
  ok: boolean;
  /** 使えないときの影響 */
  impact: string;
  required: boolean;
}

function wasmSimd(): boolean {
  try {
    // SIMD 命令を含む最小のモジュール
    return WebAssembly.validate(
      new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]),
    );
  } catch {
    return false;
  }
}

export function detectCapabilities(): Capability[] {
  const nav = navigator as Navigator & { wakeLock?: unknown };
  return [
    { id: 'crypto', label: M.t01 /* 暗号化（Web Crypto） */, ok: Boolean(crypto?.subtle), impact: M.t02 /* 記録を安全に保存できません */, required: true },
    { id: 'idb', label: M.t03 /* 端末内の保存（IndexedDB） */, ok: typeof indexedDB !== 'undefined', impact: M.t04 /* 記録を保存できません */, required: true },
    { id: 'wasm', label: M.t05 /* AIの実行（WebAssembly SIMD） */, ok: wasmSimd(), impact: M.t06 /* 音声認識と文の埋め込みが使えません（クイック入力… */, required: false },
    { id: 'mic', label: M.t07 /* マイク */, ok: Boolean(navigator.mediaDevices?.getUserMedia), impact: M.t08 /* 聞き取りが使えません（クイック入力は使えます） */, required: false },
    { id: 'worklet', label: M.t09 /* 音声の取り込み（AudioWorklet） */, ok: typeof AudioWorkletNode !== 'undefined', impact: M.t10 /* 聞き取りが使えません */, required: false },
    { id: 'cache', label: M.t11 /* モデルの保管（Cache Storage） */, ok: typeof caches !== 'undefined', impact: M.t12 /* AIのモデルを保管できません */, required: false },
    { id: 'sw', label: M.t13 /* オフライン（Service Worker） */, ok: 'serviceWorker' in navigator, impact: M.t14 /* 通信なしでは起動できません */, required: false },
    { id: 'wakelock', label: M.t15 /* 画面を点けたままにする（Wake Lock） */, ok: Boolean(nav.wakeLock), impact: M.t16 /* 聞き取り中に画面が消えると止まります。端末の自動… */, required: false },
    { id: 'persist', label: M.t17 /* 保存の永続化 */, ok: Boolean(navigator.storage?.persist), impact: M.t18 /* ブラウザが記録を消すことがあります。こまめに書き… */, required: false },
    { id: 'vibrate', label: M.t19 /* 振動 */, ok: 'vibrate' in navigator, impact: M.t20 /* 緊急通知は画面の表示と点滅だけで知らせます（音は鳴らしません） */, required: false },
    { id: 'isolated', label: M.t21 /* クロスオリジン分離 */, ok: Boolean(globalThis.crossOriginIsolated), impact: M.t22 /* 影響は小さい（AIは1スレッドで動きます） */, required: false },
  ];
}
