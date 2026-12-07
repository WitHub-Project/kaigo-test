/** インストールの案内（P7-01）：Chromium の beforeinstallprompt を受け取っておき、ボタンから出す */
import { create } from 'zustand';

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** ホーム画面から開いているか（iPhone・iPad の Safari は navigator.standalone で知らせる） */
const standalone = (): boolean =>
  (window.matchMedia?.('(display-mode: standalone)').matches ?? false) ||
  (window.matchMedia?.('(display-mode: window-controls-overlay)').matches ?? false) ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export const useInstall = create<{ event: InstallEvent | null; installed: boolean }>(() => ({
  event: null,
  installed: standalone(),
}));

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  useInstall.setState({ event: e as InstallEvent });
});
window.addEventListener('appinstalled', () => useInstall.setState({ event: null, installed: true }));

export async function promptInstall(): Promise<void> {
  const e = useInstall.getState().event;
  if (!e) return;
  await e.prompt();
  await e.userChoice;
  useInstall.setState({ event: null });
}

