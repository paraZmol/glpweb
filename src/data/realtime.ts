import {
  connectDatabaseEmulator,
  type Database,
  getDatabase,
  goOffline,
  goOnline,
  onValue,
  ref,
} from 'firebase/database';
import { app, realtimeTarget } from './firebase';

// Realtime Database is connected only while something needs it: a map that is open or a shift
// that publishes (CLAUDE.md rule 7; the free plan allows 100 connections at once). Each of them
// holds the connection and lets it go when done; with nobody holding it, it is cut. Nothing
// connects before the first hold: the app that never opens a map never opens a connection.

let database: Database | null = null;
let holds = 0;
let connected = false;

function databaseNow(): Database {
  if (database !== null) return database;
  database = getDatabase(app, realtimeTarget.url);
  const { emulator } = realtimeTarget;
  if (emulator) connectDatabaseEmulator(database, emulator.host, emulator.port);
  onValue(ref(database, '.info/connected'), (snapshot) => {
    connected = snapshot.val() === true;
  });
  return database;
}

/**
 * Keeps Realtime Database connected until the returned function is called (once; calling it
 * again does nothing). The last one to let go cuts the connection, which also fires what the
 * publishers left for a disconnection (their position marked offline).
 */
export function holdRealtime(): () => void {
  const held = databaseNow();
  holds += 1;
  if (holds === 1) goOnline(held);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds -= 1;
    if (holds === 0) {
      connected = false;
      goOffline(held);
    }
  };
}

/** The database, for code that already holds the connection. */
export function heldDatabase(): Database {
  if (holds === 0) throw new Error('Realtime Database used without holdRealtime()');
  return databaseNow();
}

/**
 * Whether the connection is up right now. A write made while it is down would wait and reach
 * the server later stamped with the time it arrives: an old position shown as current. The
 * publisher skips those instead.
 */
export function isRealtimeConnected(): boolean {
  return holds > 0 && connected;
}
