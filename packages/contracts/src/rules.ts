/**
 * The parts of the contract the app needs at run time, without Zod: importing
 * them keeps the validation library out of the app bundle. The app imports
 * everything else from this package as types only.
 */

/** Public name: 3 to 16 letters, digits or underscores. Accents and ñ are fine. */
export const HANDLE_PATTERN = /^[\p{L}\p{N}_]{3,16}$/u;

/** Error codes the app reacts to. Others are generic failures. */
export const ERROR_CODES = {
  invalidRequest: 'invalid_request',
  unauthorized: 'unauthorized',
  notFound: 'not_found',
  handleTaken: 'handle_taken',
  alreadyPlayed: 'already_played',
  sessionClosed: 'session_closed',
  rejected: 'rejected',
  tooManyRequests: 'too_many_requests',
} as const;
