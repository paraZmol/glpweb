// What each version of a legal text IS: the day it was published and the SHA-256 of its file in
// docs/legal (UTF-8, line ends as LF). With it, "this account accepted terms 0.2" names one exact
// text, which can be found again in the history of the repository.
//
// APPEND ONLY. Every change of text bumps the version (docs/PLAN.md §11): add a new edition at
// the end of its list and never touch an earlier line, because accounts accepted that text.
// text-editions.test.ts fails when a document changes without a new edition.
//
// There is no 0.1 here: that number covered several wordings, so it identifies none.
import { PRIVACY_VERSION, TERMS_VERSION } from './versions';

/** Nobody accepts the cookie notice, but it is published with a version and a date like the others. */
export const COOKIES_VERSION = '0.11';

export const LEGAL_TEXT_IDS = ['terms', 'privacy', 'cookies'] as const;
export type LegalTextId = (typeof LEGAL_TEXT_IDS)[number];

export interface LegalTextEdition {
  version: string;
  /** ISO date in the header of the document. */
  publishedOn: string;
  sha256: string;
}

export const LEGAL_TEXT_FILES: Record<LegalTextId, string> = {
  terms: 'docs/legal/terminos.md',
  privacy: 'docs/legal/privacidad.md',
  cookies: 'docs/legal/cookies.md',
};

export const CURRENT_TEXT_VERSIONS: Record<LegalTextId, string> = {
  terms: TERMS_VERSION,
  privacy: PRIVACY_VERSION,
  cookies: COOKIES_VERSION,
};

export const LEGAL_TEXT_EDITIONS: Record<LegalTextId, readonly LegalTextEdition[]> = {
  terms: [
    {
      version: '0.2',
      publishedOn: '2026-10-11',
      sha256: '9287fa2f05e1dd03b6d877fb1eee7ecb8ff6c12230c00a7bc50fa9d896ac556b',
    },
    {
      version: '0.3',
      publishedOn: '2026-10-12',
      sha256: '35eb957fc0b3bdf5b8fcb36f1aba61fb2e935bbef372398dfc7f731efcac1679',
    },
    {
      version: '0.4',
      publishedOn: '2026-10-12',
      sha256: 'b17d8d246b339124190599a174e51799339993deb0d5b6ef7147e939e44cce9d',
    },
    {
      version: '0.5',
      publishedOn: '2026-10-15',
      sha256: '42e9c7525af7b9002a697c88de86cbc23f2174d622c41f6af9229f4debae95b1',
    },
    {
      version: '0.6',
      publishedOn: '2026-10-16',
      sha256: '401dd31b167ce3743872a3016f12e3602b591566e33d7aef1bec65422ece44b7',
    },
    {
      version: '0.7',
      publishedOn: '2026-11-15',
      sha256: '8be1020551d74b3b9f1041b3d119d47abd9fa0fe611832fdb4f8526d57add5aa',
    },
    {
      version: '0.8',
      publishedOn: '2026-12-13',
      sha256: '4703f5fb3e12fc6dd44f9623c0964b67ac15d37450fd9032bbf154311971bee5',
    },
    {
      version: '0.9',
      publishedOn: '2026-12-16',
      sha256: '3b8f91a8b15098df98eccbf984819553d2a8f63048cabca5fceb461f44839187', // public-ok: SHA-256 fingerprint of docs/legal/terminos.md, not a phone
    },
    {
      version: '0.10',
      publishedOn: '2026-12-21',
      sha256: 'bf0278b9eee9e1243dbc27b0b65e25b3ed25d8af33ee778e0f6216d0e8e57251',
    },
    {
      version: '0.11',
      publishedOn: '2026-12-21',
      sha256: 'f35385148fc8f0368b1dacdcb88b77bb1e319dd7703eb2ab100eb109f39c7b00',
    },
  ],
  privacy: [
    {
      version: '0.2',
      publishedOn: '2026-10-11',
      sha256: 'a02ab353835b6822258bec78c6d8219f01ce152980b7f61ce44673937a9c6d66',
    },
    {
      version: '0.3',
      publishedOn: '2026-10-12',
      sha256: 'd1a5f7669344c7a3474e412d19c6a0d97995bb54d3db20754bfcbab038d654f3',
    },
    {
      version: '0.4',
      publishedOn: '2026-10-12',
      sha256: 'bcea2e4753198871b450209a6c52d013e69d004b849f5a2881b7b7cae18b2784',
    },
    {
      version: '0.5',
      publishedOn: '2026-10-15',
      sha256: '416b004b7b67fb633814dc31f8c1e507522d3feed018dc9815686237f3ef035f',
    },
    {
      version: '0.6',
      publishedOn: '2026-10-16',
      sha256: 'e67c269f79282c3dea099b7261f5bbcb8ab13e83f67b85148caa3bc965654fda',
    },
    {
      version: '0.7',
      publishedOn: '2026-11-15',
      sha256: 'b01df29079f42e58b882039b02b55bea69448fac7e32b2a68f5ee09082838377',
    },
    {
      version: '0.8',
      publishedOn: '2026-11-22',
      sha256: 'f984cbc3f886341c083ec5ebbc85a22890e7a4a8ec43970902e766da3e75e836',
    },
    {
      version: '0.9',
      publishedOn: '2026-12-13',
      sha256: '958d64e361907d2124a82c547398f137e8ef8484b59fc3139b51b73a3259886e',
    },
    {
      version: '0.10',
      publishedOn: '2026-12-16',
      sha256: '696948d3a33ddcb4f4ce87c05352a4ed7128d39f8f1241bc014aced294ac061b',
    },
    {
      version: '0.11',
      publishedOn: '2026-12-16',
      sha256: '119f7f74d0322e67fdf7277494cd2f587ba095cae78583a2560003c599a8da55',
    },
    {
      version: '0.12',
      publishedOn: '2026-12-21',
      sha256: '1ecc9250ae6fc4d882c6ff043e5e1e8f4ce8147326ca1a2ef3079bf18b53eee8',
    },
    {
      version: '0.13',
      publishedOn: '2026-12-29',
      sha256: '1f140404db5a8bafc374ebb4ab0822965eb43b217c010569cda3d8c862a39603',
    },
  ],
  cookies: [
    {
      version: '0.2',
      publishedOn: '2026-10-11',
      sha256: '0aedc2bba8ee4172de81d368c16b134e769d0b21a268ee87790bca2851d268fa',
    },
    {
      version: '0.3',
      publishedOn: '2026-10-12',
      sha256: '2ed09db53cc01972265e5015aac597806f0a14b19269deb81b9783617b065c85',
    },
    {
      version: '0.4',
      publishedOn: '2026-10-14',
      sha256: '3b1eca355cbc2fcaa4e1a801a43a0f601519a3ac9da1b1af5e288baea90f7b4b',
    },
    {
      version: '0.5',
      publishedOn: '2026-11-15',
      sha256: 'dafe50de043ff3fd08bdd18a4d3c07f2ed07c9b81979a3a9732a51d3b3544196',
    },
    {
      version: '0.6',
      publishedOn: '2026-11-22',
      sha256: '34196c955f860e2642f99ca457055bd445d9c0ae6132737e411251e00c350171',
    },
    {
      version: '0.7',
      publishedOn: '2026-12-16',
      sha256: 'f154fc7f0ccfdceef7863acca3d513b32245e7e10252bdf3b4ea822088912296',
    },
    {
      version: '0.8',
      publishedOn: '2026-12-17',
      sha256: '0697009dec22b8b3d96c8648da6b95873226822d19878160677c9bb57b271536',
    },
    {
      version: '0.9',
      publishedOn: '2026-12-21',
      sha256: 'e9265677ca79ad3dafdafbe4bfa712ba9c96a95a6c246eb468c6a98d69cd198d',
    },
    {
      version: '0.10',
      publishedOn: '2026-12-29',
      sha256: '9a052667846dec5145157556d8cffd5aed77bca4078b4c4a65a6b0d2fe3395e9',
    },
    {
      version: '0.11',
      publishedOn: '2026-12-30',
      sha256: '1d0db32cd2a9cdb68cccbfdf943c0125c40e333ded3265d100e8b0591ba7b0a2',
    },
  ],
};

/** The edition in force of a text: the last one of its list. */
export function currentEditionOf(id: LegalTextId): LegalTextEdition {
  const edition = LEGAL_TEXT_EDITIONS[id].at(-1);
  if (!edition) throw new Error(`No edition recorded for the legal text "${id}"`);
  return edition;
}
