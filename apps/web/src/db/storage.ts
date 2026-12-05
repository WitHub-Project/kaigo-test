/**
 * 保存の永続化と容量（P3-09）、シークレットモードの推定（P3-10）
 */

export interface StorageStatus {
  persisted: boolean;
  usage: number;
  quota: number;
  /** 空きが1GB未満 */
  low: boolean;
}

export async function requestPersistence(): Promise<boolean> {
  if (!navigator.storage?.persist) return false;
  if (await navigator.storage.persisted?.()) return true;
  return navigator.storage.persist();
}

export async function storageStatus(): Promise<StorageStatus> {
  const persisted = (await navigator.storage?.persisted?.()) ?? false;
  const est = (await navigator.storage?.estimate?.()) ?? {};
  const usage = est.usage ?? 0;
  const quota = est.quota ?? 0;
  return { persisted, usage, quota, low: quota > 0 && quota - usage < 1024 ** 3 };
}

/**
 * シークレット（プライベート）モードらしいかを推定する。閉じるとデータが消えるため、記録を止めて警告する。
 * 確実ではないため、判定の根拠も返す
 */
export async function detectPrivateMode(): Promise<{ likely: boolean; reason?: string }> {
  try {
    const est = await navigator.storage?.estimate?.();
    const quota = est?.quota ?? 0;
    const heap = (performance as Performance & { memory?: { jsHeapSizeLimit: number } }).memory?.jsHeapSizeLimit;
    // Chromium のシークレットでは容量がメモリの大きさに比べて小さい
    if (heap && quota > 0 && quota < heap * 2) return { likely: true, reason: 'quota' };
    if (quota > 0 && quota < 120 * 1024 * 1024) return { likely: true, reason: 'quota' };
  } catch {
    /* 続けて別の方法で確かめる */
  }
  // Firefox のプライベートでは Service Worker が使えない
  if (window.isSecureContext && !('serviceWorker' in navigator)) return { likely: true, reason: 'serviceWorker' };
  // Safari のプライベートでは OPFS が使えない
  try {
    await navigator.storage?.getDirectory?.();
  } catch (e) {
    if (String((e as Error).message).toLowerCase().includes('unknown transient')) return { likely: true, reason: 'opfs' };
  }
  return { likely: false };
}

export const formatBytes = (n: number): string =>
  n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)}GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(0)}MB` : `${Math.round(n / 1024)}KB`;
