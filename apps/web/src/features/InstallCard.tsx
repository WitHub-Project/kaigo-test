import { installGuideKey, type InstallGuideKey } from '../lib/install-guide';
import { promptInstall, useInstall } from '../lib/install';
import { Button, Card } from '../ui/kit';
import { installCardText as M, installSteps } from '../messages/screens/installCard';

function Steps({ k }: { k: InstallGuideKey }) {
  return (
    <ol className="list-decimal space-y-1 pl-6 text-sm">
      {installSteps[k].steps.map((s) => (
        <li key={s}>{s}</li>
      ))}
    </ol>
  );
}

/** アプリとして入れると、全画面で開け、通信がなくても起動しやすい（P7-01・P11-04：すべての端末に手順を出す） */
export function InstallCard() {
  const { event, installed } = useInstall();
  if (installed) return null;
  const key = installGuideKey({ userAgent: navigator.userAgent, platform: navigator.platform, maxTouchPoints: navigator.maxTouchPoints });
  return (
    <Card className="space-y-3">
      <h2 className="font-bold">📲 {M.title}</h2>
      <p className="text-sm">{M.lead}</p>
      {event && (
        <Button variant="primary" onClick={() => void promptInstall()}>
          {M.t02 /* アプリとして入れる */}
        </Button>
      )}
      <div>
        <p className="mb-1 text-sm font-bold">{installSteps[key].label}</p>
        <Steps k={key} />
      </div>
      <details>
        <summary className="cursor-pointer text-sm">{M.otherDevices}</summary>
        <div className="mt-2 space-y-3">
          {(Object.keys(installSteps) as InstallGuideKey[])
            .filter((k) => k !== key && k !== 'other')
            .map((k) => (
              <div key={k}>
                <p className="mb-1 text-sm font-bold">{installSteps[k].label}</p>
                <Steps k={k} />
              </div>
            ))}
        </div>
      </details>
    </Card>
  );
}
