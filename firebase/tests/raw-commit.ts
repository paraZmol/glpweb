// A commit sent straight to the REST API of the Firestore emulator, as a modified client would:
// every write travels as it is written here, also several to the same document, with nothing
// merged or reordered by the SDK.
import { EMULATOR_HOST, emulatorPorts } from '../../scripts/lane-ports.mjs';
import { emailOf } from './helpers';

/** The server's time of the request. */
export const NOW = Symbol('request time');

/** Adds to a number on the server, like `increment` of the SDK. */
export class Add {
  constructor(readonly by: number | Double) {}
}

/** A number sent as a double even when it is whole (`1.0`), which the SDK never does. */
export class Double {
  constructor(readonly value: number) {}
}

export interface RawWrite {
  path: string;
  fields: Record<string, unknown>;
}

const base64Url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** An unsigned token of a Google session of `uid`, the kind the emulator accepts. */
export function tokenOf(uid: string, projectId: string): string {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    sub: uid,
    user_id: uid,
    email: emailOf(uid),
    email_verified: true,
    firebase: { sign_in_provider: 'google.com', identities: {} },
    iat: now,
    auth_time: now,
    exp: now + 3600,
    aud: projectId,
    iss: `https://securetoken.google.com/${projectId}`,
  };
  return `${base64Url({ alg: 'none', typ: 'JWT' })}.${base64Url(claims)}.`;
}

function valueOf(value: unknown): Record<string, unknown> {
  if (value === null) return { nullValue: null };
  if (value instanceof Double) return { doubleValue: value.value };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (Array.isArray(value)) return { arrayValue: { values: value.map(valueOf) } };
  const fields = Object.entries(value as object).map(([key, inner]) => [key, valueOf(inner)]);
  return { mapValue: { fields: Object.fromEntries(fields) } };
}

export function encode(root: string, { path, fields }: RawWrite) {
  const entries = Object.entries(fields);
  const plain = entries.filter(([, value]) => value !== NOW && !(value instanceof Add));
  return {
    update: {
      name: `${root}/${path}`,
      fields: Object.fromEntries(plain.map(([key, value]) => [key, valueOf(value)])),
    },
    updateMask: { fieldPaths: plain.map(([key]) => key) },
    updateTransforms: entries
      .filter(([, value]) => value === NOW || value instanceof Add)
      .map(([fieldPath, value]) =>
        value instanceof Add
          ? { fieldPath, increment: valueOf(value.by) }
          : { fieldPath, setToServerValue: 'REQUEST_TIME' },
      ),
  };
}

/** Commits `writes` in order, in one request, as `uid`. Returns the HTTP status. */
export async function rawCommit(
  projectId: string,
  uid: string,
  writes: RawWrite[],
): Promise<number> {
  const root = `projects/${projectId}/databases/(default)/documents`;
  const response = await fetch(
    `http://${EMULATOR_HOST}:${emulatorPorts().firestore}/v1/${root}:commit`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenOf(uid, projectId)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ writes: writes.map((write) => encode(root, write)) }),
    },
  );
  await response.text();
  return response.status;
}
