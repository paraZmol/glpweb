import { useSyncExternalStore } from 'react';
import {
  installAsk,
  type InstallAsk,
  installKind,
  type InstallKind,
  isInstallHintDismissed,
  promptInstall,
  subscribeInstall,
} from './install-prompt';

/** What this device can do to install Hornilla right now, kept up to date. */
export function useInstallKind(): InstallKind {
  return useSyncExternalStore(subscribeInstall, installKind, () => 'none');
}

/** Whether the person already closed the install card with "Ahora no". */
export function useInstallHintDismissed(): boolean {
  return useSyncExternalStore(subscribeInstall, isInstallHintDismissed, () => true);
}

/** Where the browser's install dialog stands, kept up to date. */
export function useInstallAsk(): InstallAsk {
  return useSyncExternalStore(subscribeInstall, installAsk, () => 'idle');
}

/** Opens the browser's install dialog; `isAsking` while it waits for the person's answer. */
export function usePromptInstall(): { isAsking: boolean; install: () => Promise<void> } {
  const isAsking = useInstallAsk() === 'asking';
  const install = async () => {
    await promptInstall();
  };
  return { isAsking, install };
}
