import { useEffect } from 'react';
import { useApp } from '../app/state';
import { formatBytes } from '../db/storage';
import { Banner, Button, Card } from '../ui/kit';

const LABEL = { embed: '文の理解（分類の精度を上げる）', speech: '音声認識（聞き取り）' } as const;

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
      <h2 className="mb-2 font-bold">端末内のAIモデル</h2>
      <p className="mb-3 text-sm text-ink/70 dark:text-white/70">
        モデルは初回に一度だけ取得し、この端末に保管します。音声も記録も外へは送りません。取得中もクイック入力・文字入力は使えます。
      </p>
      <ul className="space-y-3">
        {(['embed', 'speech'] as const).map((g) => {
          const m = models[g];
          const pct = m.progress ? Math.floor((m.progress.loaded / m.progress.total) * 100) : 0;
          return (
            <li key={g} className="flex flex-wrap items-center gap-3">
              <span className="min-w-48 flex-1">
                {LABEL[g]}
                {m.size ? <span className="text-sm text-ink/60 dark:text-white/60">（{formatBytes(m.size)}）</span> : null}
              </span>
              {m.state === 'ready' && <span className="font-bold text-green-700 dark:text-green-300">✓ 取得済み</span>}
              {m.state === 'downloading' && (
                <span className="flex items-center gap-2" role="status">
                  <progress max={100} value={pct} className="w-40" aria-label={`${LABEL[g]}の取得`} />
                  {pct}%
                </span>
              )}
              {(m.state === 'missing' || m.state === 'error' || m.state === 'unknown') && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    if (cellular() && !window.confirm('モバイル通信のようです。大きなファイルを取得しますか？')) return;
                    void downloadModels(g);
                  }}
                >
                  取得する
                </Button>
              )}
              {m.state === 'error' && <Banner tone="alert" className="w-full">{m.error}</Banner>}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
