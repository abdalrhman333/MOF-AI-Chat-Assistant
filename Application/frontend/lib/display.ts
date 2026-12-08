/** Pure display rules, kept out of the components so they can be tested
 *  without rendering anything and reasoned about in one place. */
import type { Citation, Lang, Project, ProjectDocument } from "./types";
import { docTypeLabel, translate, type TextKey } from "./i18n";

/** Arabic, Syriac, Thaana, Arabic Supplement and the presentation forms. */
export const RTL = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/;

export const KB_PAGE_SIZE = 5;

/** An outcome decides how a reply is SHOWN. The model already decided what
 *  it is; this only picks a colour. */
export const STYLE: Record<string, "assistant" | "refusal"> = {
  answered: "assistant",
  conversational: "assistant",
  out_of_scope: "refusal",
  rejected_language: "refusal",
};

export function styleFor(outcome: string | undefined): "assistant" | "refusal" {
  return (outcome && STYLE[outcome]) || "assistant";
}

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

/** Anything not finished and not failed is still in the pipeline. */
export function statusOf(doc: ProjectDocument): "indexed" | "failed" | "processing" {
  if (doc.indexing_status === "indexed") return "indexed";
  if (doc.indexing_status === "failed") return "failed";
  return "processing";
}

/**
 * A source chip's words, built from the citation's own fields and never from
 * the model's. The label is the fallback, so a citation with nothing else
 * still reads.
 */
export function chipText(lang: Lang, citation: Citation): string {
  if (citation.source === "project_record") return translate(lang, "spmrecord");
  const name = citation.doc_type
    ? docTypeLabel(lang, citation.doc_type)
    : citation.filename || citation.label || "";
  const where = citation.page
    ? `${translate(lang, "page")} ${citation.page}`
    : citation.section || "";
  return where ? `${name} - ${where}` : name;
}

/**
 * Several passages often come from the same page of the same document, and
 * each is its own citation. The reader needs each SOURCE once, so citations
 * that would read identically are kept a single time.
 */
export function uniqueCitations(lang: Lang, citations: Citation[]): Citation[] {
  const seen = new Set<string>();
  const out: Citation[] = [];
  for (const citation of citations) {
    const text = chipText(lang, citation);
    if (seen.has(text)) continue;
    seen.add(text);
    out.push(citation);
  }
  return out;
}

/** The "grounded" line appears only when something other than the SPM record
 *  backs the answer. */
export function showsGroundedLine(
  grounded: boolean | undefined,
  citations: Citation[] | undefined,
): boolean {
  return Boolean(
    grounded && (citations || []).some((c) => c.source !== "project_record"),
  );
}

export interface KbCounts {
  all: number;
  indexed: number;
  processing: number;
  failed: number;
}

export type KbFilter = keyof KbCounts;

export function countByStatus(docs: ProjectDocument[]): KbCounts {
  const counts: KbCounts = {
    all: docs.length,
    indexed: 0,
    processing: 0,
    failed: 0,
  };
  for (const doc of docs) counts[statusOf(doc)] += 1;
  return counts;
}

export function filterDocuments(
  lang: Lang,
  docs: ProjectDocument[],
  filter: KbFilter,
  query: string,
): ProjectDocument[] {
  const q = query.trim().toLowerCase();
  return docs.filter(
    (d) =>
      (filter === "all" || statusOf(d) === filter) &&
      (!q ||
        [d.filename, d.doc_type, docTypeLabel(lang, d.doc_type)].some((v) =>
          (v || "").toLowerCase().includes(q),
        )),
  );
}

export interface Paged<T> {
  page: number;
  pages: number;
  start: number;
  shown: T[];
}

/** Clamps the page rather than trusting it: filtering down to fewer rows
 *  while on page 3 must not leave the table empty with a pager that says
 *  otherwise. */
export function paginate<T>(rows: T[], page: number, size = KB_PAGE_SIZE): Paged<T> {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const clamped = Math.min(Math.max(page, 0), pages - 1);
  const start = clamped * size;
  return { page: clamped, pages, start, shown: rows.slice(start, start + size) };
}

export function showingSummary(
  lang: Lang,
  rows: number,
  start: number,
  shown: number,
): string {
  return translate(lang, "kbshowing" as TextKey)
    .replace("{from}", String(rows ? start + 1 : 0))
    .replace("{to}", String(start + shown))
    .replace("{total}", String(rows));
}
