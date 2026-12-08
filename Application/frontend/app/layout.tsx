import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "منصة الوكيل الذكي — Smart Agent Platform",
  icons: { icon: [{ url: "/assets/logo.svg", type: "image/svg+xml" }] },
};

/**
 * Arabic is the starting language, so the document opens right-to-left; the
 * language toggle rewrites both attributes at runtime. Rendered here rather
 * than guessed from a header because the export is static — there is no
 * request to read when this HTML is produced.
 */
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
