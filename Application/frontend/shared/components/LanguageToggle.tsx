import type { Lang } from "@/shared/lib/types";

/** Two buttons, `aria-pressed` saying which language is live. The same
 *  control appears on the sign-in screen and in the top bar. */
export function LanguageToggle({
  lang,
  onChange,
}: {
  lang: Lang;
  onChange: (next: Lang) => void;
}) {
  return (
    <div className="langtoggle" role="group" aria-label="Language">
      {(["en", "ar"] as const).map((code) => (
        <button
          key={code}
          type="button"
          data-lang={code}
          aria-pressed={lang === code}
          onClick={() => onChange(code)}
        >
          {code.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
