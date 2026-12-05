import { isIos, promptInstall, useInstall } from '../lib/install';
import { Button, Card } from '../ui/kit';

/** アプリとして入れると、全画面で開け、通信がなくても起動しやすい */
export function InstallCard() {
  const { event, installed } = useInstall();
  if (installed) return null;
  if (event) {
    return (
      <Card className="flex flex-wrap items-center gap-3">
        <p className="flex-1 text-sm">ホーム画面に入れると、アプリとして全画面で使えます。</p>
        <Button size="sm" variant="primary" onClick={() => void promptInstall()}>
          アプリとして入れる
        </Button>
      </Card>
    );
  }
  if (isIos()) {
    return (
      <Card>
        <p className="text-sm">iPad・iPhone では、Safari の共有ボタン（□と↑）から「ホーム画面に追加」を選ぶと、アプリとして使えます。</p>
      </Card>
    );
  }
  return null;
}
