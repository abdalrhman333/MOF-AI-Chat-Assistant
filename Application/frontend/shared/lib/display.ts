/** Pure display rules shared by every use case, kept out of the components
 *  so they can be tested without rendering anything.
 *
 *  Anything here is used by MORE THAN ONE tab. A rule only your own tab
 *  needs belongs in your own folder — see usecases/assistant/lib/display.ts
 *  for the chat and knowledge-base rules that used to sit alongside these. */
import type { Lang, Project } from "./types";

/** Arabic, Syriac, Thaana, Arabic Supplement and the presentation forms. */
export const RTL = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/;


/** An explicit reply language wins; otherwise the text decides. Set as soon
 *  as there is text to judge, so an Arabic answer does not write
 *  left-to-right and jump when it finishes. */
export function directionOf(text: string, lang?: string | null): "rtl" | "ltr" {
  if (lang === "ar") return "rtl";
  if (lang === "en") return "ltr";
  return RTL.test(text) ? "rtl" : "ltr";
}

export function projectName(project: Project, lang: Lang): string {
  const own = lang === "ar" ? project.name_ar : project.name_en;
  return own || project.display_name || project.code;
}

/** Both names, as the picker lists them. */
export function bothNames(project: Project): string {
  return (
    [project.name_ar, project.name_en].filter(Boolean).join(" — ") ||
    project.display_name ||
    project.code
  );
}

/**
 * Gregorian with Latin digits, which is how the design writes dates, in the
 * viewer's own timezone — the server sends UTC.
 */
export function formatDate(lang: Lang, value: Date, withTime = false): string {
  // ⚠️ Checked before anything formats it. The single-file build wrapped
  // Intl in a try and fell back to toISOString() — which throws on an
  // invalid date for the same reason Intl does, so the fallback could not
  // catch the one case it existed for. Callers guard today, which is why it
  // never surfaced; a caller that forgets should get a dash, not a crash.
  if (Number.isNaN(value.getTime())) return "—";
  try {
    const locale = lang === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB";
    const options: Intl.DateTimeFormatOptions = {
      day: "numeric",
      month: "long",
      year: "numeric",
    };
    if (withTime) Object.assign(options, { hour: "2-digit", minute: "2-digit" });
    return new Intl.DateTimeFormat(locale, options).format(value);
  } catch {
    return value.toISOString().slice(0, 10);
  }
}
