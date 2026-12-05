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
    { id: 'crypto', label: '暗号化（Web Crypto）', ok: Boolean(crypto?.subtle), impact: '記録を安全に保存できません', required: true },
    { id: 'idb', label: '端末内の保存（IndexedDB）', ok: typeof indexedDB !== 'undefined', impact: '記録を保存できません', required: true },
    { id: 'wasm', label: 'AIの実行（WebAssembly SIMD）', ok: wasmSimd(), impact: '音声認識と文の埋め込みが使えません（クイック入力と文字入力は使えます）', required: false },
    { id: 'mic', label: 'マイク', ok: Boolean(navigator.mediaDevices?.getUserMedia), impact: '聞き取りが使えません（クイック入力は使えます）', required: false },
    { id: 'worklet', label: '音声の取り込み（AudioWorklet）', ok: typeof AudioWorkletNode !== 'undefined', impact: '聞き取りが使えません', required: false },
    { id: 'cache', label: 'モデルの保管（Cache Storage）', ok: typeof caches !== 'undefined', impact: 'AIのモデルを保管できません', required: false },
    { id: 'sw', label: 'オフライン（Service Worker）', ok: 'serviceWorker' in navigator, impact: '通信なしでは起動できません', required: false },
    { id: 'wakelock', label: '画面を点けたままにする（Wake Lock）', ok: Boolean(nav.wakeLock), impact: '聞き取り中に画面が消えると止まります。端末の自動ロックを長めにしてください', required: false },
    { id: 'persist', label: '保存の永続化', ok: Boolean(navigator.storage?.persist), impact: 'ブラウザが記録を消すことがあります。こまめに書き出してください', required: false },
    { id: 'vibrate', label: '振動', ok: 'vibrate' in navigator, impact: '緊急通知は音と画面の点滅だけで知らせます', required: false },
    { id: 'isolated', label: 'クロスオリジン分離', ok: Boolean(globalThis.crossOriginIsolated), impact: '影響は小さい（AIは1スレッドで動きます）', required: false },
  ];
}
