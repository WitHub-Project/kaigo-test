import { useCallback, useEffect, useState } from 'react';

/** 非同期の読み込み（再読み込みの関数付き） */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]): { data: T | undefined; error: string | null; reload: () => void; loading: boolean } {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [n, setN] = useState(0);
  // 呼び出し側が依存を渡す汎用の読み込み（deps が変わったら読み直す）
  // eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/use-memo
  const run = useCallback(fn, deps);
  useEffect(() => {
    let alive = true;
    // 読み直しの間は「読み込み中」を表示する
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    run()
      .then((d) => alive && (setData(d), setError(null)))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [run, n]);
  return { data, error, loading, reload: () => setN((x) => x + 1) };
}

/** イベントの処理の中で使う現在時刻 */
export const nowMs = (): number => Date.now();

export const fmtDateTime = (ms: number) =>
  new Date(ms).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
export const fmtDate = (ms: number) => new Date(ms).toLocaleDateString('ja-JP', { year: 'numeric', month: 'numeric', day: 'numeric' });
export const fmtTime = (ms: number) => new Date(ms).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
