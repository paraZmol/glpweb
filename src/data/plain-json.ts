import { DocumentReference, GeoPoint, Timestamp } from 'firebase/firestore';
import type { JsonRecord, JsonValue } from '../domain/account/data-export';

// Stored documents as plain JSON, for "Download my data" (PLAN 10.2b-a): the same shapes as
// toPlainJson in scripts/admin-common.mjs (dates as ISO text), with points made readable.

/** One stored value as JSON: dates as ISO text, points as latitude and longitude. */
export function toPlainValue(value: unknown): JsonValue {
  if (value === null || value === undefined) return null;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value instanceof GeoPoint) return { latitude: value.latitude, longitude: value.longitude };
  if (value instanceof DocumentReference) return value.path;
  if (Array.isArray(value)) return value.map(toPlainValue);
  if (typeof value === 'object') return toPlainRecord(value as Record<string, unknown>);
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  return typeof value === 'number' && Number.isFinite(value) ? value : String(value);
}

/** A stored document as a JSON object. */
export function toPlainRecord(data: Record<string, unknown>): JsonRecord {
  return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, toPlainValue(value)]));
}
