import { useEffect } from 'react';
import { watchEditedForms } from '@/lib/pwa/edited-forms';
import { startServiceWorker } from '@/lib/pwa/service-worker';
import { UpdateNotice } from './update-notice';

/**
 * The installable app's part of the frame (PLAN 7.2): registers the service worker, watches
 * whether a form is half written and offers the new version. Its own chunk, loaded after the
 * first paint: none of this is needed to draw the first screen.
 */
export function PwaManager() {
  useEffect(() => {
    startServiceWorker();
    return watchEditedForms();
  }, []);
  return <UpdateNotice />;
}
