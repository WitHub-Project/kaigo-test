import { isIos, promptInstall, useInstall } from '../lib/install';
import { Button, Card } from '../ui/kit';
import { installCardText as M } from '../messages/screens/installCard';

/** アプリとして入れると、全画面で開け、通信がなくても起動しやすい */
export function InstallCard() {
  const { event, installed } = useInstall();
  if (installed) return null;
  if (event) {
    return (
      <Card className="flex flex-wrap items-center gap-3">
        <p className="flex-1 text-sm">{M.t01 /* ホーム画面に入れると、アプリとして全画面で使えま… */}</p>
        <Button size="sm" variant="primary" onClick={() => void promptInstall()}>
          {M.t02 /* アプリとして入れる */}</Button>
      </Card>
    );
  }
  if (isIos()) {
    return (
      <Card>
        <p className="text-sm">{M.t03 /* iPad・iPhone では、Safari の共… */}</p>
      </Card>
    );
  }
  return null;
}
