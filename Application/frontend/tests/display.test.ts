import { describe, expect, test } from "vitest";
import {
  bothNames,
  directionOf,
  formatDate,
  projectName,
} from "@/shared/lib/display";
import {
  chipText,
  countByStatus,
  filterDocuments,
  paginate,
  showingSummary,
  showsGroundedLine,
  statusOf,
  styleFor,
  uniqueCitations,
} from "@/usecases/assistant/lib/display";
import type { Citation, Project, ProjectDocument } from "@/shared/lib/types";

const doc = (over: Partial<ProjectDocument> = {}): ProjectDocument => ({
  filename: "charter.pdf",
  doc_type: "Project Charter",
  indexing_status: "indexed",
  ...over,
});

describe("direction", () => {
  test("an explicit reply language wins over the text", () => {
    expect(directionOf("hello", "ar")).toBe("rtl");
    expect(directionOf("مرحبا", "en")).toBe("ltr");
  });

  test("without one, Arabic text reads right-to-left", () => {
    expect(directionOf("ما هي المخاطر؟")).toBe("rtl");
    expect(directionOf("What are the risks?")).toBe("ltr");
  });

  test("a stray Arabic word in English text still turns the bubble", () => {
    // Deliberate: the old build behaved this way, and a mixed answer reads
    // better in the direction of the script that carries its meaning.
    expect(directionOf("The project مشروع")).toBe("rtl");
  });

  test("an empty or unknown language falls through to the text", () => {
    expect(directionOf("مرحبا", "")).toBe("rtl");
    expect(directionOf("hello", null)).toBe("ltr");
  });
});

describe("reply styling", () => {
  test("answers and small talk are assistant bubbles", () => {
    expect(styleFor("answered")).toBe("assistant");
    expect(styleFor("conversational")).toBe("assistant");
  });

  test("a refusal is styled as one", () => {
    expect(styleFor("out_of_scope")).toBe("refusal");
    expect(styleFor("rejected_language")).toBe("refusal");
  });

  test("an outcome nobody anticipated is shown, not hidden", () => {
    expect(styleFor("something_new")).toBe("assistant");
    expect(styleFor(undefined)).toBe("assistant");
  });
});

describe("source chips", () => {
  test("the SPM record names itself rather than a file", () => {
    expect(chipText("ar", { source: "project_record" })).toBe("سجل المشروع في SPM");
    expect(chipText("en", { source: "project_record" })).toBe("SPM project record");
  });

  test("a document chip carries its type and page", () => {
    const c: Citation = { source: "document", doc_type: "Risk Register", page: 4 };
    expect(chipText("en", c)).toBe("Risk Register - p. 4");
    expect(chipText("ar", c)).toBe("سجل المخاطر - ص 4");
  });

  test("a section stands in when there is no page", () => {
    expect(
      chipText("en", { source: "document", doc_type: "Project Charter", section: "Scope" }),
    ).toBe("Project Charter - Scope");
  });

  test("the filename, then the label, is the fallback", () => {
    expect(chipText("en", { source: "document", filename: "x.pdf" })).toBe("x.pdf");
    expect(chipText("en", { source: "document", label: "somewhere" })).toBe("somewhere");
  });

  test("five passages from one page of one document make ONE chip", () => {
    const five: Citation[] = Array.from({ length: 5 }, () => ({
      source: "document",
      doc_type: "Risk Register",
      page: 1,
    }));
    expect(uniqueCitations("ar", five)).toHaveLength(1);
  });

  test("different pages of the same document stay separate", () => {
    const two: Citation[] = [
      { source: "document", doc_type: "Risk Register", page: 1 },
      { source: "document", doc_type: "Risk Register", page: 2 },
    ];
    expect(uniqueCitations("ar", two)).toHaveLength(2);
  });

  test("de-duplication follows the reader's language, not the raw fields", () => {
    // Two labels that differ in English but not once translated must still
    // collapse for an Arabic reader, because what they SEE is the same.
    const pair: Citation[] = [
      { source: "document", doc_type: "Risk Register", page: 1 },
      { source: "document", doc_type: "Risk Register", page: 1, filename: "other.pdf" },
    ];
    expect(uniqueCitations("ar", pair)).toHaveLength(1);
  });
});

describe("the grounded line", () => {
  test("appears when a document backs the answer", () => {
    expect(showsGroundedLine(true, [{ source: "document" }])).toBe(true);
  });

  test("does not appear for the SPM record alone", () => {
    // The record is structured data, not a passage the model read.
    expect(showsGroundedLine(true, [{ source: "project_record" }])).toBe(false);
  });

  test("does not appear when the reply is not grounded", () => {
    expect(showsGroundedLine(false, [{ source: "document" }])).toBe(false);
    expect(showsGroundedLine(undefined, undefined)).toBe(false);
  });
});

describe("project names", () => {
  const p: Project = { code: "PRJ-02", name_ar: "بوابة", name_en: "Portal" };

  test("the reader's own language leads", () => {
    expect(projectName(p, "ar")).toBe("بوابة");
    expect(projectName(p, "en")).toBe("Portal");
  });

  test("a missing name falls back rather than printing nothing", () => {
    expect(projectName({ code: "PRJ-09", name_ar: null, name_en: null }, "ar")).toBe(
      "PRJ-09",
    );
    expect(
      projectName(
        { code: "PRJ-09", name_ar: null, name_en: null, display_name: "IRETP" },
        "ar",
      ),
    ).toBe("IRETP");
  });

  test("the picker shows both names at once", () => {
    expect(bothNames(p)).toBe("بوابة — Portal");
    expect(bothNames({ code: "X", name_ar: null, name_en: "Only" })).toBe("Only");
    expect(bothNames({ code: "X", name_ar: null, name_en: null })).toBe("X");
  });
});

describe("document status", () => {
  test("indexed and failed are themselves", () => {
    expect(statusOf(doc({ indexing_status: "indexed" }))).toBe("indexed");
    expect(statusOf(doc({ indexing_status: "failed" }))).toBe("failed");
  });

  test("anything unfinished is still in the pipeline", () => {
    expect(statusOf(doc({ indexing_status: "pending" }))).toBe("processing");
    expect(statusOf(doc({ indexing_status: null }))).toBe("processing");
  });

  test("counts cover every document once, plus the total", () => {
    const counts = countByStatus([
      doc(),
      doc({ indexing_status: "failed" }),
      doc({ indexing_status: null }),
    ]);
    expect(counts).toEqual({ all: 3, indexed: 1, processing: 1, failed: 1 });
  });
});

describe("knowledge-base filtering", () => {
  const docs = [
    doc({ filename: "charter.pdf", doc_type: "Project Charter" }),
    doc({ filename: "risks.xlsx", doc_type: "Risk Register", indexing_status: "failed" }),
    doc({ filename: "weekly.docx", doc_type: "Weekly Status Report", indexing_status: null }),
  ];

  test("a status filter keeps only that status", () => {
    expect(filterDocuments("en", docs, "failed", "")).toHaveLength(1);
    expect(filterDocuments("en", docs, "all", "")).toHaveLength(3);
  });

  test("search matches the filename", () => {
    expect(filterDocuments("en", docs, "all", "weekly")).toHaveLength(1);
  });

  test("search matches the English type even for an Arabic reader", () => {
    // The type is stored in English; a reader searching either language
    // should find it, so both the raw label and the translation are matched.
    expect(filterDocuments("ar", docs, "all", "Risk Register")).toHaveLength(1);
    expect(filterDocuments("ar", docs, "all", "سجل المخاطر")).toHaveLength(1);
  });

  test("search ignores case and surrounding space", () => {
    expect(filterDocuments("en", docs, "all", "  CHARTER ")).toHaveLength(1);
  });

  test("filter and search apply together", () => {
    expect(filterDocuments("en", docs, "failed", "charter")).toHaveLength(0);
  });
});

describe("paging", () => {
  const rows = Array.from({ length: 12 }, (_, i) => i);

  test("five to a page", () => {
    expect(paginate(rows, 0).shown).toEqual([0, 1, 2, 3, 4]);
    expect(paginate(rows, 1).shown).toEqual([5, 6, 7, 8, 9]);
    expect(paginate(rows, 2).shown).toEqual([10, 11]);
    expect(paginate(rows, 0).pages).toBe(3);
  });

  test("a page past the end is clamped, not left blank", () => {
    // Filtering down to fewer rows while on page 3 must not leave the table
    // empty with a pager that claims otherwise.
    const page = paginate(rows, 99);
    expect(page.page).toBe(2);
    expect(page.shown).toEqual([10, 11]);
  });

  test("a negative page is clamped too", () => {
    expect(paginate(rows, -3).page).toBe(0);
  });

  test("no rows is still one page, not zero", () => {
    const page = paginate([], 0);
    expect(page.pages).toBe(1);
    expect(page.shown).toEqual([]);
  });

  test("the summary counts from one, and says zero when there is nothing", () => {
    expect(showingSummary("en", 12, 5, 5)).toBe("Showing 6 to 10 of 12");
    expect(showingSummary("en", 0, 0, 0)).toBe("Showing 0 to 0 of 0");
  });
});

describe("dates", () => {
  test("Latin digits in both languages, as the design writes them", () => {
    const when = new Date(Date.UTC(2026, 10, 8, 9, 30));
    expect(formatDate("en", when)).toMatch(/2026/);
    expect(formatDate("ar", when)).toMatch(/2026/);
    // Arabic-Indic digits would mean the locale fell back to its default.
    expect(formatDate("ar", when)).not.toMatch(/[٠-٩]/);
  });

  test("an invalid date reads as a dash rather than crashing the screen", () => {
    // The single-file build wrapped Intl in a try whose fallback called
    // toISOString() — which throws on an invalid date too, so the guard
    // could not catch the one case it was written for.
    expect(formatDate("en", new Date(Number.NaN))).toBe("—");
    expect(() => formatDate("ar", new Date("nonsense"))).not.toThrow();
  });
});
