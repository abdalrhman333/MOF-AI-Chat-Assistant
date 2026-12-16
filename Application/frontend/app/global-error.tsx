"use client";

/**
 * The net under the net.
 *
 * `error.tsx` is rendered INSIDE the root layout, so it cannot help when
 * the root layout itself is what threw. This one replaces the whole
 * document, which is why it has to carry its own <html> and <body>: there
 * is no layout left to supply them.
 *
 * It therefore cannot use the stylesheet either -- globals.css is imported
 * by the layout that just failed. Hence the inline style, which is the one
 * place in this project where that is correct rather than lazy. Arabic
 * first, matching the site.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  console.error(error);

  return (
    <html lang="ar" dir="rtl">
      <body
        style={{
          margin: 0,
          display: "grid",
          placeItems: "center",
          minHeight: "100vh",
          fontFamily: "system-ui, sans-serif",
          color: "#10292B",
          background: "#F6F9F9",
          textAlign: "center",
          padding: "24px",
        }}
      >
        <div>
          <h1 style={{ fontSize: "18px" }}>
            تعذّر تحميل الصفحة / The page could not be loaded
          </h1>
          <p style={{ color: "#6F8081", fontSize: "14px" }}>
            يُرجى المحاولة مرة أخرى.
            <br />
            Please try again.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              padding: "10px 18px",
              border: 0,
              borderRadius: "8px",
              background: "#005459",
              color: "#fff",
              fontSize: "14px",
              cursor: "pointer",
            }}
          >
            إعادة المحاولة / Try again
          </button>
        </div>
      </body>
    </html>
  );
}
