"use client";

import { useState } from "react";
import { LanguageToggle } from "./LanguageToggle";
import type { Lang } from "@/shared/lib/types";
import type { TextKey } from "@/shared/lib/i18n";
import { checkAll, email as isEmail, required } from "@/shared/lib/validate";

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
  // One complaint per field, kept as text keys so they re-translate when
  // the language is switched. See shared/lib/validate.ts.
  const [bad, setBad] = useState<{ email?: TextKey; password?: TextKey }>({});

  return (
    <section id="login">
      <LanguageToggle lang={lang} onChange={onLang} />
      <form
        className="card"
        id="loginForm"
        autoComplete="on"
        // The browser's own "please fill this in" bubble is in the
        // browser's language, not the page's, so it is switched off and the
        // checks below do the talking -- in Arabic when the page is Arabic.
        noValidate
        onSubmit={async (event) => {
          event.preventDefault();
          const problems = checkAll({
            email: { value: email, rules: [required, isEmail] },
            password: { value: password, rules: [required] },
          });
          setBad(problems);
          // Nothing is sent while the form is wrong. The server checks the
          // same values again -- this only saves a pointless request.
          if (Object.keys(problems).length > 0) return;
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
            aria-invalid={bad.email ? true : undefined}
            aria-describedby={bad.email ? "emailError" : undefined}
            onChange={(e) => {
              setEmail(e.target.value);
              // The complaint goes as soon as the person starts fixing it.
              if (bad.email) setBad({ ...bad, email: undefined });
            }}
          />
          {bad.email ? (
            <p className="fielderror" id="emailError">
              {t(bad.email)}
            </p>
          ) : null}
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
            aria-invalid={bad.password ? true : undefined}
            aria-describedby={bad.password ? "passwordError" : undefined}
            onChange={(e) => {
              setPassword(e.target.value);
              if (bad.password) setBad({ ...bad, password: undefined });
            }}
          />
          {bad.password ? (
            <p className="fielderror" id="passwordError">
              {t(bad.password)}
            </p>
          ) : null}
        </div>
        <button className="btn" id="loginBtn" type="submit" disabled={busy}>
          {t("signin")}
        </button>
        <p className="note">{t("ssonote")}</p>
      </form>
    </section>
  );
}
