/**
 * What this browser remembers: the project the session is locked to, the
 * conversation under way, the screen, and the handful of recently used
 * projects.
 *
 * It decides only where the page RESUMES and what order a list is in. The
 * server still authorises the project and the conversation's owner on every
 * request, so a stale or tampered entry resumes nothing it should not. The
 * saved session is tied to the signed-in username, so one user's selection
 * never carries over to another's on a shared machine.
 *
 * Storage can be unavailable — private windows, blocked site data, and the
 * server-rendered pass of a static export where there is no window at all —
 * so every read and write fails soft.
 */

export const RECENT_KEY = "enjaz.recentProjects";
export const RECENT_MAX = 3;
export const SESSION_KEY = "enjaz.session";

export interface SavedSession {
  project: string;
  conversation: string | null;
  view: "chat" | "kb";
}

function store(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readSession(username: string | null | undefined): SavedSession | null {
  try {
    const raw = store()?.getItem(SESSION_KEY);
    const saved: unknown = JSON.parse(raw || "null");
    if (
      !saved ||
      typeof saved !== "object" ||
      !username ||
      (saved as { user?: unknown }).user !== username ||
      typeof (saved as { project?: unknown }).project !== "string"
    ) {
      return null;
    }
    const row = saved as { project: string; conversation?: unknown; view?: unknown };
    return {
      project: row.project,
      conversation: typeof row.conversation === "string" ? row.conversation : null,
      view: row.view === "kb" ? "kb" : "chat",
    };
  } catch {
    return null;
  }
}

export function saveSession(
  username: string | null | undefined,
  project: string | null | undefined,
  conversation: string | null,
  view: "chat" | "kb",
): void {
  if (!username || !project) return;
  try {
    store()?.setItem(
      SESSION_KEY,
      JSON.stringify({ user: username, project, conversation, view }),
    );
  } catch {
    /* nothing to do: the page works without it */
  }
}

export function clearSession(): void {
  try {
    store()?.removeItem(SESSION_KEY);
  } catch {
    /* as above */
  }
}

export function recentProjects(): string[] {
  try {
    const stored: unknown = JSON.parse(store()?.getItem(RECENT_KEY) || "[]");
    return Array.isArray(stored)
      ? stored.filter((c): c is string => typeof c === "string")
      : [];
  } catch {
    return [];
  }
}

export function rememberProject(code: string): string[] {
  const next = [code, ...recentProjects().filter((c) => c !== code)].slice(
    0,
    RECENT_MAX,
  );
  try {
    store()?.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* as above */
  }
  return next;
}
