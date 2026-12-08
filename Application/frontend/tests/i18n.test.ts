import { describe, expect, test } from "vitest";
import { AR, DOC_TYPES_AR, EN, docTypeLabel, translate } from "@/shared/lib/i18n";

describe("the two languages", () => {
  test("hold exactly the same keys", () => {
    // TypeScript already enforces this at build time; the test is here so
    // the guarantee survives anyone loosening the type.
    expect(Object.keys(EN).sort()).toEqual(Object.keys(AR).sort());
  });

  test("have no empty strings, which would render as a blank label", () => {
    for (const [key, value] of Object.entries({ ...AR, ...EN })) {
      expect(value, key).not.toBe("");
    }
  });

  test("keep the placeholders the paging summary depends on", () => {
    for (const table of [AR, EN]) {
      expect(table.kbshowing).toContain("{from}");
      expect(table.kbshowing).toContain("{to}");
      expect(table.kbshowing).toContain("{total}");
    }
  });

  test("translate picks the asked-for language", () => {
    expect(translate("ar", "signin")).toBe("تسجيل الدخول");
    expect(translate("en", "signin")).toBe("Sign in");
  });
});

describe("document types", () => {
  test("are translated for an Arabic reader", () => {
    expect(docTypeLabel("ar", "Risk Register")).toBe("سجل المخاطر");
  });

  test("are left alone for an English reader", () => {
    expect(docTypeLabel("en", "Risk Register")).toBe("Risk Register");
  });

  test("a type nobody has translated is SHOWN, not hidden", () => {
    // A new label from the pipeline must never make a document disappear
    // from the knowledge-base page.
    expect(docTypeLabel("ar", "Procurement Plan")).toBe("Procurement Plan");
  });

  test("a missing type reads as a dash, not as empty space", () => {
    expect(docTypeLabel("ar", null)).toBe("—");
    expect(docTypeLabel("en", "")).toBe("—");
  });

  test("the unclassified label is translated like any other", () => {
    expect(DOC_TYPES_AR["Unclassified"]).toBe("غير مصنفة");
  });
});
