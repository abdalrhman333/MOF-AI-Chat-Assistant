"use client";

import type { TextKey } from "@/shared/lib/i18n";

/**
 * THE THREE SCREENS EVERY TAB NEEDS: waiting, nothing, broken.
 *
 * Use these instead of writing your own. Then every use case waits and
 * fails in the same way, in both languages, and the user is never left
 * looking at a blank white area wondering whether it is still loading.
 *
 * In your own screen:
 *
 *   if (busy)  return <Loading t={session.t} />;
 *   if (error) return <ErrorState t={session.t} onRetry={load} />;
 *   if (!rows.length) return <Empty t={session.t} />;
 *
 * WHAT TO DO WITH A FAILED REQUEST -- the house rule for all tabs:
 *
 *   403 while signed in  -> the session is gone; sign out and show
 *                           t("expired"). Use isSessionLoss() in
 *                           shared/lib/failure.ts, which is the one place
 *                           that decides this.
 *   429                  -> t("tooFast"); api.ts already words it.
 *   anything else        -> <ErrorState onRetry={...} />
 *
 * ⚠️ There is no 401 here. This backend answers 403 for "no session" and
 * for "not your project" alike, on purpose: a client that can tell them
 * apart learns whether a project exists. So a 403 is never shown as "not
 * allowed" -- it is handled as a lost session.
 *
 * The server's own refusals are already worded for a reader (see DENIED in
 * api/app.py); anything else that arrives is developer text, so prefer the
 * wording here over printing it.
 */

type T = (key: TextKey) => string;

/** Waiting for something. */
export function Loading({ t }: { t: T }) {
  return (
    <div className="state" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <p>{t("loading")}</p>
    </div>
  );
}

/** The request worked and there is simply nothing to show. NOT an error --
 *  never show a red box for an empty list. */
export function Empty({ t, message }: { t: T; message?: string }) {
  return (
    <div className="state">
      <p>{message ?? t("empty")}</p>
    </div>
  );
}

/** Something broke. `onRetry` draws the button; leave it out when trying
 *  again cannot possibly help (a 403, for instance). */
export function ErrorState({
  t,
  title,
  message,
  onRetry,
}: {
  t: T;
  title?: string;
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="state" role="alert">
      <h2>{title ?? t("errorTitle")}</h2>
      <p>{message ?? t("errorBody")}</p>
      {onRetry ? (
        <button className="btn" type="button" onClick={onRetry}>
          {t("retry")}
        </button>
      ) : null}
    </div>
  );
}
