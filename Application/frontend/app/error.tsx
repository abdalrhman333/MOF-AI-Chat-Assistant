"use client";

/**
 * THE LAST SAFETY NET.
 *
 * If any component in the page throws an error nobody caught, React throws
 * away the whole screen and draws this instead. Without this file the user
 * gets a blank white page.
 *
 * `reset` tries to draw the page again. It is worth one click: a failed
 * first request often works the second time.
 *
 * This is the net, not the plan. Handle the failures you expect inside
 * your own screen with <ErrorState> -- see shared/components/States.tsx.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // The message is for whoever is debugging, not for the user: it is in one
  // language and can mention internals. The user gets the wording below.
  console.error(error);

  return (
    <div className="state" role="alert">
      <h2>تعذّر إكمال العملية / That did not work</h2>
      <p>
        حدث خطأ غير متوقع. حاول مرة أخرى.
        <br />
        Something went wrong. Please try again.
      </p>
      <button className="btn" type="button" onClick={reset}>
        إعادة المحاولة / Try again
      </button>
    </div>
  );
}
