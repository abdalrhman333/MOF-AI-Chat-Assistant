/**
 * FORM CHECKS -- the frontend half only.
 *
 * This exists so a bad value is caught before a request is sent, and so
 * the message is in the user's language. It is a courtesy, not a defence:
 * a request can be sent without the form, so THE BACKEND MUST CHECK THE
 * SAME THING AGAIN. Treat anything that arrives at an endpoint as
 * untrusted, however carefully the form was written.
 *
 * A rule returns a text key (see shared/lib/i18n.ts) when the value is
 * wrong, or null when it is fine, so the message is translated at the
 * moment it is drawn -- switching language re-labels the error too.
 *
 * Using it:
 *
 *   const errors = checkAll({
 *     title:  { value: title,  rules: [required] },
 *     email:  { value: email,  rules: [required, isEmail] },
 *   });
 *   if (Object.keys(errors).length) { setErrors(errors); return; }
 *
 * Then under each input:
 *
 *   {errors.title ? <p className="fielderror">{t(errors.title)}</p> : null}
 *
 * No library. Add your own rules here when more than one use case needs
 * them; keep one-off rules in your own folder.
 */
import type { TextKey } from "./i18n";

export type Rule = (value: string) => TextKey | null;

/** Anything but blank. Every other rule ignores a blank value, so this is
 *  the one that decides whether blank is allowed. */
export const required: Rule = (value) =>
  value.trim().length > 0 ? null : "vRequired";

/** Deliberately loose. The only way to know an address works is to send
 *  mail to it, so this just catches typing mistakes. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const email: Rule = (value) => {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return EMAIL.test(trimmed) ? null : "vEmail";
};

/** The first complaint about one value, or null. */
export function check(value: string, rules: readonly Rule[]): TextKey | null {
  for (const rule of rules) {
    const problem = rule(value);
    if (problem) return problem;
  }
  return null;
}

/** The first complaint about each field. An empty object means the form is
 *  good to send. */
export function checkAll<K extends string>(
  fields: Record<K, { value: string; rules: readonly Rule[] }>,
): Partial<Record<K, TextKey>> {
  const problems: Partial<Record<K, TextKey>> = {};
  for (const name of Object.keys(fields) as K[]) {
    const field = fields[name];
    const problem = check(field.value, field.rules);
    if (problem) problems[name] = problem;
  }
  return problems;
}
