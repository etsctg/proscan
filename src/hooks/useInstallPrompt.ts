import { useSyncExternalStore } from 'react';
import { isIOS, isStandalone } from '../utils/permissions';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

// Registered at import time: Chrome can fire the event before React has mounted.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferred = e as BeforeInstallPromptEvent;
  emit();
});
window.addEventListener('appinstalled', () => { installed = true; deferred = null; emit(); });
window.matchMedia('(display-mode: standalone)').addEventListener?.('change', emit);

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export type InstallResult = 'prompted' | 'ios' | 'manual';

export function useInstallPrompt() {
  const hidden = useSyncExternalStore(subscribe, () => installed || isStandalone());
  async function install(): Promise<InstallResult> {
    if (deferred) {
      const event = deferred;
      await event.prompt(); // native Android / desktop dialog
      await event.userChoice;
      deferred = null; // the event can only be used once
      emit();
      return 'prompted';
    }
    return isIOS() ? 'ios' : 'manual';
  }
  return { canShow: !hidden, install };
}
