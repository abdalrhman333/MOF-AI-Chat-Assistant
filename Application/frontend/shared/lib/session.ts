"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "./api";
import { translate, type TextKey } from "./i18n";
import {
  clearSession,
  readSession,
  rememberProject,
  saveSession,
  type SavedSession,
} from "./storage";
import type { Account, Lang, Project } from "./types";

/**
 * THE SHARED SESSION. Every use case is handed this and nothing else.
 *
 * It holds only what the whole site shares: who is signed in, which project
 * the session is locked to, the language, which sub-view the sidebar has
 * highlighted, and what this browser remembers.
 *
 * It holds NOTHING belonging to one use case -- no conversation, no
 * documents, no streaming. That lives in the use case's own folder, so a
 * second tab cannot break the first one by touching this file. UC3's half is
 * usecases/assistant/lib/useAssistant.ts.
 *
 * The frontend renders decisions; it never makes them. The project list, the
 * welcome, the detected language and every refusal all come from the API.
 */
export function useSession() {
  const [lang, setLang] = useState<Lang>("ar");
  const [me, setMe] = useState<Account | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [current, setCurrent] = useState<Project | null>(null);
  const [booted, setBooted] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [picker, setPicker] = useState<{ open: boolean; required: boolean }>({
    open: false,
    required: false,
  });

  // Which sub-link under the open tab is highlighted. A plain id, so the
  // session never needs to know what a given use case's sub-views mean.
  const [subView, setSubViewState] = useState<string>("chat");

  // What storage held when the page loaded, for the open tab to pick up once.
  // Null after a sign-in: a sign-in always chooses afresh.
  const [restored, setRestored] = useState<SavedSession | null>(null);

  const t = useCallback((key: TextKey) => translate(lang, key), [lang]);

  // Read inside async flows, where a state value captured at render time
  // would be the one from before the flow started.
  const langRef = useRef(lang);
  const meRef = useRef(me);
  const currentRef = useRef(current);
  const subViewRef = useRef(subView);
  useEffect(() => void (langRef.current = lang), [lang]);
  useEffect(() => void (meRef.current = me), [me]);
  useEffect(() => void (currentRef.current = current), [current]);
  useEffect(() => void (subViewRef.current = subView), [subView]);

  // The open conversation's id, told to the session by whichever use case
  // owns it. The session does not use it for anything except remembering
  // where to resume.
  const convRef = useRef<string | null>(null);

  // Asked before the locked project is changed: the open tab answers whether
  // there is anything to lose. Registered by the tab; no tab, no question.
  const guardRef = useRef<(() => boolean) | null>(null);
  const setLeaveGuard = useCallback((guard: (() => boolean) | null) => {
    guardRef.current = guard;
  }, []);

  const persist = useCallback(() => {
    saveSession(
      meRef.current?.username,
      currentRef.current?.code,
      convRef.current,
      subViewRef.current === "kb" ? "kb" : "chat",
    );
  }, []);

  /** Told by the open tab when its conversation starts, changes or ends. */
  const rememberConversation = useCallback(
    (id: string | null) => {
      convRef.current = id;
      persist();
    },
    [persist],
  );

  const setSubView = useCallback(
    (id: string) => {
      setSubViewState(id);
      subViewRef.current = id;
      persist();
    },
    [persist],
  );

  /* ------------------------------ signing out ------------------------------ */

  const toLogin = useCallback(() => {
    // Signing out, or a session that ended, forgets the saved selection: the
    // next sign-in on this browser -- perhaps by someone else -- chooses
    // afresh. Setting `current` to null is also what tells the open tab to
    // throw away everything it was showing.
    clearSession();
    convRef.current = null;
    setMe(null);
    setProjects([]);
    setCurrent(null);
    setRestored(null);
    setSubViewState("chat");
    subViewRef.current = "chat";
    setPicker({ open: false, required: false });
  }, []);

  const endSession = useCallback(() => {
    // The cookie expired, or the account was removed. Showing a dead screen
    // that 403s on every request is worse than saying so once.
    toLogin();
    setLoginError(translate(langRef.current, "expired"));
  }, [toLogin]);

  /* ------------------------------ projects ------------------------------ */

  const switchProject = useCallback(
    (next: Project) => {
      setCurrent(next);
      currentRef.current = next;
      // The conversation belonged to the project being left.
      convRef.current = null;
      rememberProject(next.code);
      persist();
    },
    [persist],
  );

  const confirmProject = useCallback(
    (next: Project) => {
      setPicker({ open: false, required: false });
      const now = currentRef.current;
      if (now && next.code === now.code) return;
      // A conversation is bound to one project for its lifetime, so switching
      // means a new one. The open tab decides whether that is worth a warning
      // -- the session has no idea what the tab is showing.
      if (guardRef.current && !guardRef.current()) return;
      switchProject(next);
    },
    [switchProject],
  );

  /* ------------------------------ entering ------------------------------ */

  const enterApp = useCallback(async (account: Account, fresh: boolean) => {
    setMe(account);
    meRef.current = account;
    setCurrent(null);
    currentRef.current = null;
    convRef.current = null;
    setRestored(null);

    const list = await api<Project[]>("/api/projects");
    setProjects(list);

    if (!list.length) {
      // Nothing to lock to, so no picker. The open tab says so on screen.
      clearSession();
      return;
    }

    // A SIGN-IN always asks: the session is locked to one project, and that
    // is a choice the user makes on purpose each time -- never one the page
    // makes from what was used last. A REFRESH is not a sign-in: the user
    // already chose, so the page picks up where they were, and asks only if
    // there is nothing valid to pick up.
    if (!fresh) {
      const saved = readSession(account.username);
      const project = saved && list.find((p) => p.code === saved.project);
      if (saved && project) {
        setCurrent(project);
        currentRef.current = project;
        setSubViewState(saved.view);
        subViewRef.current = saved.view;
        convRef.current = saved.conversation;
        // Handed to the open tab, which reopens whatever it had. Only the tab
        // knows what a conversation id means.
        setRestored(saved);
        return;
      }
    }
    clearSession();
    setPicker({ open: true, required: true });
  }, []);

  const signIn = useCallback(
    async (email: string, password: string) => {
      setLoginError(null);
      try {
        const account = await api<Account>("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
        await enterApp(account, true);
      } catch (error) {
        // One message for a wrong password and an unknown address -- the
        // server does not distinguish them, and neither should the screen.
        const failure = error as ApiError;
        setLoginError(
          failure.status === 403
            ? translate(langRef.current, "loginFailed")
            : failure.message,
        );
      }
    },
    [enterApp],
  );

  const signOut = useCallback(async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    toLogin();
  }, [toLogin]);

  /* ------------------------------ boot ------------------------------ */

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const account = await api<Account>("/api/auth/me");
        if (!cancelled) await enterApp(account, false);
      } catch {
        // Not signed in -- the sign-in screen is the one to show.
      } finally {
        if (!cancelled) setBooted(true);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Boots once. enterApp is stable enough for this, and re-running the
    // boot on a re-render would restart the session the user is in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The document's language and direction follow the toggle.
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);

  return {
    lang,
    setLang,
    t,
    me,
    booted,
    projects,
    current,
    loginError,
    picker,
    subView,
    setSubView,
    restored,
    setLeaveGuard,
    rememberConversation,
    endSession,
    signIn,
    signOut,
    openPicker: () => setPicker({ open: true, required: false }),
    closePicker: () => setPicker({ open: false, required: false }),
    confirmProject,
  };
}

/** What every use-case tab is handed. Deliberately the whole return value of
 *  the hook above, so a tab cannot be given something the session does not
 *  actually have. */
export type Session = ReturnType<typeof useSession>;
