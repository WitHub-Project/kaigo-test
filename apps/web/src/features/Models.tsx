import { useEffect } from 'react';
import { useApp } from '../app/state';
import { formatBytes } from '../db/storage';
import { Banner, Button, Card } from '../ui/kit';
import { modelsText as M } from '../messages/screens/models';
import { fmt } from '../messages/ja';

const LABEL = { embed: M.t01 /* 文の理解（分類の精度を上げる） */, speech: M.t02 /* 音声認識（聞き取り） */ } as const;

function cellular(): boolean {
  const c = (navigator as Navigator & { connection?: { type?: string; saveData?: boolean; effectiveType?: string } }).connection;
  return Boolean(c && (c.type === 'cellular' || c.saveData));
}

/** モデルの取得の状態（P7-03）。取得中もクイック入力は使える */
export function ModelCard({ compact }: { compact?: boolean }) {
  const { models, downloadModels, refreshModels } = useApp();
  useEffect(() => {
    void refreshModels();
  }, [refreshModels]);
  const missing = (['embed', 'speech'] as const).filter((g) => models[g].state !== 'ready');
  if (compact && missing.length === 0) return null;
  return (
    <Card>
      <h2 className="mb-2 font-bold">{M.t03 /* 端末内のAIモデル */}</h2>
      <p className="mb-3 text-sm text-ink/70 dark:text-white/70">
        {M.t04 /* モデルは初回に一度だけ取得し、この端末に保管しま… */}</p>
      <ul className="space-y-3">
        {(['embed', 'speech'] as const).map((g) => {
          const m = models[g];
          const pct = m.progress ? Math.floor((m.progress.loaded / m.progress.total) * 100) : 0;
          return (
            <li key={g} className="flex flex-wrap items-center gap-3">
              <span className="min-w-48 flex-1">
                {LABEL[g]}
                {m.size ? <span className="text-sm text-ink/75 dark:text-white/75">（{formatBytes(m.size)}）</span> : null}
              </span>
              {m.state === 'ready' && <span className="font-bold text-green-700 dark:text-green-300">{M.t05 /* ✓ 取得済み */}</span>}
              {m.state === 'downloading' && (
                <span className="flex items-center gap-2" role="status">
                  <progress max={100} value={pct} className="w-40" aria-label={fmt(M.t06 /* {0}の取得 */, LABEL[g])} />
                  {pct}%
                </span>
              )}
              {(m.state === 'missing' || m.state === 'error' || m.state === 'unknown') && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    if (cellular() && !window.confirm(M.t07 /* モバイル通信のようです。大きなファイルを取得しま… */)) return;
                    void downloadModels(g);
                  }}
                >
                  {M.t08 /* 取得する */}</Button>
              )}
              {m.state === 'error' && <Banner tone="alert" className="w-full">{m.error}</Banner>}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
