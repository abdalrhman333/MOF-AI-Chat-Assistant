/**
 * What a failed request MEANS -- decided once, here.
 *
 * This existed in four places before, written out in full each time:
 *
 *     if (error instanceof ApiError && error.status === 403 && me) ...
 *
 * Four copies of a security decision is three chances to get it wrong, and
 * the one that is forgotten fails open -- the user keeps clicking in a
 * session the server has already stopped honouring.
 *
 * ⚠️ **There is no 401 in this API.** The backend answers 403 for "you have
 * no session", "that signature is forged" and "that project is not yours"
 * alike. That is deliberate: a client that could tell them apart could walk
 * the ministry's project list by watching which refusal came back. See
 * `identity.py` and the AccessDenied handler in `api/app.py`.
 *
 * The cost of that choice lands here: a 403 cannot be read as "not
 * allowed", because it is far more often "your session is gone". So we
 * treat it as a lost session whenever the browser thought it was signed
 * in, and sign out rather than leaving a dead page on screen.
 */
import { ApiError } from "./api";

/** True when this failure means the session is no longer good.
 *
 *  `signedIn` matters: the very same 403 during sign-in is a wrong
 *  password, and ending a session that never started would hide that. */
export function isSessionLoss(error: unknown, signedIn: boolean): boolean {
  return signedIn && error instanceof ApiError && error.status === 403;
}

/** The sentence to show for a failure.
 *
 *  `api.ts` has already turned the server's refusals into reader-facing
 *  text, including the rate limit; what reaches here otherwise is a
 *  network failure or a bug, and those carry their own message. */
export function messageFor(error: unknown): string {
  return (error as Error).message;
}
