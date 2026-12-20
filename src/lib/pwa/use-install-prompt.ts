import { useSyncExternalStore } from 'react';
import {
  installKind,
  type InstallKind,
  isInstallHintDismissed,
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
