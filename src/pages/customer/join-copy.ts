import {
  AlreadyMemberError,
  InviteExpiredError,
  InviteForAnotherAccountError,
  InviteNotFoundError,
  InviteRevokedError,
  InviteUsedError,
} from '@/domain/staff/errors';
import { INVITE_TTL_DAYS } from '@/domain/staff/constants';

/**
 * No invitation in the address: the link arrived cut, or the page was reloaded or opened again
 * after the code left the address bar (PLAN §11, 2026-10-16). The screen cannot tell which, so
 * it asserts neither: opening the same link again settles both (2026-12-23). A reload while the
 * new panel was on its way lands here too, already joined: "Ir a mi inicio" leads to that panel,
 * since joining chose its distributor on this device.
 */
export const BROKEN_LINK = {
  title: 'Abre otra vez el enlace de tu invitación.',
  description: 'Si recargaste la página, abre de nuevo el mismo enlace.',
  /** Paragraphs of their own: if already joined, and if opening it again does not help. */
  notes: [
    'Si ya te uniste, toca Ir a mi inicio.',
    'Si al abrirlo vuelves a ver este aviso, el enlace llegó cortado: pide a quien te invitó que te lo envíe otra vez.',
  ],
};

const ASK_AGAIN = 'Pide una invitación nueva a quien te la envió.';

/**
 * An invitation this account cannot read: tied to another address, or missing. What to do in
 * either case; the screen puts the address of the session first ("Estás con …").
 */
export const NOT_FOR_THIS_ACCOUNT = {
  title: 'Esta invitación no es para esta cuenta.',
  description:
    'Si te invitaron con otro correo, ingresa con esa cuenta. Si no, pide que te envíen la invitación otra vez.',
};

export interface JoinStopCopy {
  title: string;
  description: string;
}

/**
 * What `/unirme` says when the invitation cannot be used (PLAN 3.2): the headline and what to
 * do about it, without repeating one in the other. Null for a refusal that is not about the
 * invitation itself (connection, a read-only distributor): the card says that one.
 */
export function joinStopCopyOf(refusal: Error, distributorName: string): JoinStopCopy | null {
  // An invitation tied to another address cannot even be read (PLAN §11, 2026-10-16): the
  // screen cannot tell it from one that does not exist: one message serves both cases and
  // asserts neither.
  if (refusal instanceof InviteNotFoundError || refusal instanceof InviteForAnotherAccountError) {
    return NOT_FOR_THIS_ACCOUNT;
  }
  if (refusal instanceof InviteExpiredError) {
    return {
      title: 'Esta invitación venció.',
      description: `Cada invitación dura ${INVITE_TTL_DAYS} días. ${ASK_AGAIN}`,
    };
  }
  if (refusal instanceof InviteUsedError) {
    return { title: 'Esta invitación ya se usó.', description: `Sirve una sola vez. ${ASK_AGAIN}` };
  }
  if (refusal instanceof InviteRevokedError) {
    return { title: 'Esta invitación fue anulada.', description: `Ya no sirve. ${ASK_AGAIN}` };
  }
  if (refusal instanceof AlreadyMemberError) {
    return refusal.isActive
      ? {
          title: `Ya formas parte de ${distributorName}.`,
          description: 'Entra a su panel desde aquí.',
        }
      : {
          title: `Ya no tienes acceso a ${distributorName}.`,
          description: 'Una invitación no te vuelve a activar: pídeselo a su titular.',
        };
  }
  return null;
}

/** The refusal is about the invitation or the membership: it takes the whole screen. */
export function isInvitationRefusal(refusal: Error): boolean {
  return joinStopCopyOf(refusal, '') !== null;
}
