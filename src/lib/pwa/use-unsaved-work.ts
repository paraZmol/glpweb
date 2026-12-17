import { useEffect } from 'react';
import { declareUnsavedWork } from './edited-forms';

/**
 * Tells the "Versión nueva" strip that this screen holds work no typed field shows (quantities
 * set with +/−, a choice by button, a point on the map), so updating asks first (PLAN 7.2).
 * Typed fields need nothing: they are watched on their own.
 */
export function useUnsavedWork(hasWork: boolean): void {
  useEffect(() => (hasWork ? declareUnsavedWork() : undefined), [hasWork]);
}
