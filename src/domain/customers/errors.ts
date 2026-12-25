import { DomainError } from '../tenancy/errors';

/**
 * The card opened to edit is no longer in the book: someone deleted it meanwhile. Nothing was
 * written; saving it again would record a consent nobody confirmed (role-walker, 2026-12-23).
 */
export class CardGoneError extends DomainError {
  constructor(readonly phone: string) {
    super(`The card of "${phone}" is no longer in the book`);
  }
}
