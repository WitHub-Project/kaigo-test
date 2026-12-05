/** インストールの案内（P7-01）：Chromium の beforeinstallprompt を受け取っておき、ボタンから出す */
import { create } from 'zustand';

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const useInstall = create<{ event: InstallEvent | null; installed: boolean }>(() => ({
  event: null,
  installed: window.matchMedia?.('(display-mode: standalone)').matches ?? false,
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

export const isIos = (): boolean => /iPad|iPhone|iPod/u.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
