import { describe, expect, test, vi } from "vitest";
import {
  RECENT_KEY,
  RECENT_MAX,
  SESSION_KEY,
  clearSession,
  readSession,
  recentProjects,
  rememberProject,
  saveSession,
} from "@/shared/lib/storage";

describe("the saved session", () => {
  test("round-trips", () => {
    saveSession("noura.alharbi", "PRJ-02", "conv-1", "kb");
    expect(readSession("noura.alharbi")).toEqual({
      project: "PRJ-02",
      conversation: "conv-1",
      view: "kb",
    });
  });

  test("belongs to one user: another signing in on this browser gets nothing", () => {
    saveSession("noura.alharbi", "PRJ-02", "conv-1", "chat");
    expect(readSession("fahad.alqahtani")).toBeNull();
  });

  test("is refused without a username, so it cannot leak to an anonymous read", () => {
    saveSession("noura.alharbi", "PRJ-02", null, "chat");
    expect(readSession(null)).toBeNull();
    expect(readSession(undefined)).toBeNull();
  });

  test("writes nothing when there is no project to remember", () => {
    saveSession("noura.alharbi", null, "conv-1", "chat");
    expect(window.localStorage.getItem(SESSION_KEY)).toBeNull();
  });

  test("an unknown view falls back to the chat rather than a blank screen", () => {
    window.localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ user: "n", project: "PRJ-01", view: "nonsense" }),
    );
    expect(readSession("n")?.view).toBe("chat");
  });

  test("a tampered conversation id that is not a string is dropped", () => {
    window.localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ user: "n", project: "PRJ-01", conversation: { a: 1 } }),
    );
    expect(readSession("n")?.conversation).toBeNull();
  });

  test("a project that is not a string makes the whole entry invalid", () => {
    window.localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ user: "n", project: 42 }),
    );
    expect(readSession("n")).toBeNull();
  });

  test("unparseable storage returns nothing instead of throwing", () => {
    window.localStorage.setItem(SESSION_KEY, "{not json");
    expect(readSession("n")).toBeNull();
  });

  test("clearing removes it", () => {
    saveSession("n", "PRJ-01", null, "chat");
    clearSession();
    expect(readSession("n")).toBeNull();
  });
});

describe("recently used projects", () => {
  test("the newest comes first and duplicates collapse", () => {
    rememberProject("PRJ-01");
    rememberProject("PRJ-02");
    rememberProject("PRJ-01");
    expect(recentProjects()).toEqual(["PRJ-01", "PRJ-02"]);
  });

  test("the list is capped", () => {
    for (const code of ["A", "B", "C", "D", "E"]) rememberProject(code);
    expect(recentProjects()).toHaveLength(RECENT_MAX);
    expect(recentProjects()[0]).toBe("E");
  });

  test("junk in storage does not become a project code", () => {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(["PRJ-01", 7, null]));
    expect(recentProjects()).toEqual(["PRJ-01"]);
  });

  test("a non-array is ignored", () => {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify({ a: 1 }));
    expect(recentProjects()).toEqual([]);
  });
});

describe("storage that is unavailable", () => {
  // Private windows and blocked site data make these throw. The page has to
  // work anyway: the saved session only decides where it RESUMES.
  test("a throwing read is treated as nothing saved", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readSession("n")).toBeNull();
    expect(recentProjects()).toEqual([]);
  });

  test("a throwing write does not bring the page down", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => saveSession("n", "PRJ-01", null, "chat")).not.toThrow();
    expect(() => rememberProject("PRJ-01")).not.toThrow();
  });

  test("a throwing remove does not bring sign-out down", () => {
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => clearSession()).not.toThrow();
  });
});
