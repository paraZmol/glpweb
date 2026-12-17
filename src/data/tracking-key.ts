import { collection, doc } from 'firebase/firestore';
import { db } from './firebase';

/**
 * A new key of Realtime Database (PLAN 6.1, §11 2026-12-16): 20 letters and digits at random,
 * the same generator as an automatic id (about 119 bits). For `/locations/{d}/{key}` and for the
 * tracking of an order. No network. Apart from tracking-keys-repo.ts so that setting an order
 * out does not load the keys of the distributor (route-weight).
 */
export function newTrackingKey(): string {
  return doc(collection(db, 'keys')).id;
}
