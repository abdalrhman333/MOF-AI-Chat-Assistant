"use client";

import { useState } from "react";
import { LanguageToggle } from "./LanguageToggle";
import type { Lang } from "@/shared/lib/types";
import type { TextKey } from "@/shared/lib/i18n";

export function SignIn({
  lang,
  onLang,
  t,
  error,
  onSubmit,
}: {
  lang: Lang;
  onLang: (next: Lang) => void;
  t: (key: TextKey) => string;
  /** Already-worded message, or null. Supplied by the caller because an
   *  expired session puts its own text here too. */
  error: string | null;
  onSubmit: (email: string, password: string) => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <section id="login">
      <LanguageToggle lang={lang} onChange={onLang} />
      <form
        className="card"
        id="loginForm"
        autoComplete="on"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          try {
            await onSubmit(email.trim(), password);
            // Cleared whether or not sign-in succeeded: a password left in
            // the field survives a failed attempt on a shared machine.
            setPassword("");
          } finally {
            setBusy(false);
          }
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="brandlogo"
          src="/assets/logo.svg"
          alt="وزارة المالية — Ministry of Finance"
        />
        <h1>{t("platform")}</h1>
        <p className="sub">{t("tagline")}</p>
        {error ? (
          <div id="loginError" className="alert" role="alert">
            {error}
          </div>
        ) : null}
        <div className="field">
          <label htmlFor="email">{t("email")}</label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="username"
            placeholder="name@enjaz.gov.sa"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="password">{t("password")}</label>
          <input
            id="password"
            name="password"
            type="password"
            required
            autoComplete="current-password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <button className="btn" id="loginBtn" type="submit" disabled={busy}>
          {t("signin")}
        </button>
        <p className="note">{t("ssonote")}</p>
      </form>
    </section>
  );
}
