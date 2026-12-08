"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api, openMessageStream, sse } from "./api";
import { directionOf, styleFor, type KbFilter } from "./display";
import { translate, type TextKey } from "./i18n";
import {
  clearSession,
  readSession,
  rememberProject,
  saveSession,
} from "./storage";
import type {
  Account,
  ChatMessage,
  DocumentsPayload,
  Lang,
  OpenedConversation,
  Project,
  Reply,
  Transcript,
} from "./types";

export type View = "chat" | "kb";

/**
 * Everything the screens do, in one place.
 *
 * The frontend renders decisions; it never makes them. The project list, the
 * welcome, the detected language, the intent, the citations and every
 * refusal all come from the API. What lives here is only which screen is up
 * and what has already been said.
 */
export function useEnjaz() {
  const [lang, setLang] = useState<Lang>("ar");
  const [me, setMe] = useState<Account | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [current, setCurrent] = useState<Project | null>(null);
  const [conversation, setConversation] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [view, setView] = useState<View>("chat");
  const [busy, setBusy] = useState(false);
  const [booted, setBooted] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [picker, setPicker] = useState<{ open: boolean; required: boolean }>({
    open: false,
    required: false,
  });
  const [starters, setStarters] = useState(false);

  // Kept above the knowledge-base screen rather than inside it, so leaving
  // for the chat and coming back does not silently reset the filter the
  // reader had chosen — as the single-file build's module globals did.
  const [kb, setKb] = useState<DocumentsPayload | null>(null);
  const [kbError, setKbError] = useState<string | null>(null);
  const [kbFilter, setKbFilter] = useState<KbFilter>("all");
  const [kbQuery, setKbQuery] = useState("");
  const [kbPage, setKbPage] = useState(0);

  const t = useCallback((key: TextKey) => translate(lang, key), [lang]);

  // Read inside async flows, where a state value captured at render time
  // would be the one from before the flow started.
  const langRef = useRef(lang);
  const meRef = useRef(me);
  const currentRef = useRef(current);
  const convRef = useRef(conversation);
  const busyRef = useRef(busy);
  const viewRef = useRef(view);
  useEffect(() => void (langRef.current = lang), [lang]);
  useEffect(() => void (meRef.current = me), [me]);
  useEffect(() => void (currentRef.current = current), [current]);
  useEffect(() => void (convRef.current = conversation), [conversation]);
  useEffect(() => void (busyRef.current = busy), [busy]);
  useEffect(() => void (viewRef.current = view), [view]);

  const seq = useRef(0);
  const nextId = () => `m${(seq.current += 1)}`;

  const push = useCallback((message: Omit<ChatMessage, "id">) => {
    const id = nextId();
    setMessages((list) => [...list, { ...message, id }]);
    return id;
  }, []);

  const remember = useCallback(
    (project: string | null, conv: string | null, where: View) => {
      saveSession(meRef.current?.username, project, conv, where);
    },
    [],
  );

  /* ------------------------------ signing out ------------------------------ */

  const toLogin = useCallback(() => {
    // Signing out, or a session that ended, forgets the saved selection: the
    // next sign-in on this browser — perhaps by someone else — chooses afresh.
    clearSession();
    setMe(null);
    setProjects([]);
    setCurrent(null);
    setConversation(null);
    setMessages([]);
    setStarters(false);
    setView("chat");
    setKb(null);
    setKbError(null);
    setKbFilter("all");
    setKbQuery("");
    setKbPage(0);
    setPicker({ open: false, required: false });
  }, []);

  const endSession = useCallback(() => {
    // The cookie expired, or the account was removed. Showing a dead chat
    // that 403s on every message is worse than saying so once. The chat is
    // cleared with it: those turns belong to a session that no longer exists.
    toLogin();
    setLoginError(translate(langRef.current, "expired"));
  }, [toLogin]);

  /* ------------------------------ conversation ------------------------------ */

  const startConversation = useCallback(async () => {
    const project = currentRef.current;
    setMessages([]);
    setStarters(false);
    if (!project) {
      push({ kind: "refusal", text: translate(langRef.current, "pickFirst") });
      return;
    }
    try {
      const opened = await api<OpenedConversation>("/api/conversations", {
        method: "POST",
        body: JSON.stringify({
          project_code: project.code,
          ui_language: langRef.current,
        }),
      });
      setConversation(opened.conversation_id);
      convRef.current = opened.conversation_id;
      remember(project.code, opened.conversation_id, viewRef.current);
      // Shown before anything is typed, so it is bilingual: with no message
      // there is no language to reply in.
      push({ kind: "welcome", text: opened.welcome });
      setStarters(true);
    } catch (error) {
      if (error instanceof ApiError && error.status === 403 && meRef.current) {
        return endSession();
      }
      push({ kind: "error", text: (error as Error).message });
    }
  }, [endSession, push, remember]);

  const restoreConversation = useCallback(
    async (token: string, project: Project) => {
      try {
        const transcript = await api<Transcript>(
          `/api/conversations/${encodeURIComponent(token)}`,
        );
        // Never show one project's exchange under another project's name.
        if (transcript.project_code !== project.code) return false;
        const restored: ChatMessage[] = [];
        if (transcript.welcome) {
          restored.push({ id: nextId(), kind: "welcome", text: transcript.welcome });
        }
        transcript.turns.forEach((turn, index) => {
          restored.push({ id: nextId(), kind: "user", text: turn.question });
          const reply = turn.reply;
          restored.push({
            id: nextId(),
            kind: styleFor(reply.outcome),
            text: reply.text,
            grounded: reply.grounded,
            citations: reply.citations,
            lang: reply.reply_language,
            // Only under the newest answer. Suggestions belong to where the
            // conversation actually is; one under every past turn would be a
            // column of stale invitations down the whole transcript.
            followUps:
              index === transcript.turns.length - 1
                ? reply.follow_ups || []
                : [],
          });
        });
        setMessages(restored);
        setConversation(transcript.conversation_id);
        convRef.current = transcript.conversation_id;
        setStarters(transcript.turns.length === 0);
        return true;
      } catch {
        // Expired, or no longer this user's: not an error worth showing. A
        // new conversation on the same project opens in its place.
        setConversation(null);
        convRef.current = null;
        setMessages([]);
        return false;
      }
    },
    [],
  );

  /* ------------------------------ asking ------------------------------ */

  const ask = useCallback(
    async (text: string) => {
      if (!convRef.current || busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setStarters(false);
      push({ kind: "user", text });
      const pendingId = push({ kind: "pending", text: "" });

      let started = false;
      let streamed = "";
      const tooFast = translate(langRef.current, "tooFast");

      const replace = (patch: Partial<ChatMessage>) =>
        setMessages((list) =>
          list.map((m) => (m.id === pendingId ? { ...m, ...patch } : m)),
        );

      try {
        const response = await openMessageStream(convRef.current, text, tooFast);
        for await (const [name, data] of sse(response)) {
          if (name === "text") {
            const chunk = (data as { text: string }).text;
            streamed += chunk;
            if (!started) {
              // First visible character: the dots give way to the answer.
              started = true;
            }
            replace({
              kind: "assistant",
              text: streamed,
              streaming: true,
              // Set as soon as there is text to judge, so an Arabic answer
              // does not write left-to-right and jump when it finishes.
              lang: directionOf(streamed) === "rtl" ? "ar" : "en",
            });
          } else if (name === "error") {
            const detail =
              (data as { detail?: string })?.detail ||
              translate(langRef.current, "interrupted");
            const failure = new ApiError(detail, 0);
            failure.partial = streamed;
            throw failure;
          } else if (name === "done") {
            // The streamed text was a preview; this is the reply that
            // settles. The final text wins over what was streamed — they
            // agree today, and if they ever stopped agreeing the
            // authoritative one is the one that was parsed and cited.
            const reply = data as Reply;
            started = true;
            replace({
              kind: styleFor(reply.outcome),
              text: reply.text,
              grounded: reply.grounded,
              citations: reply.citations || [],
              lang: reply.reply_language,
              followUps: reply.follow_ups || [],
              streaming: false,
            });
          }
        }
      } catch (error) {
        if (error instanceof ApiError && error.status === 403 && meRef.current) {
          setMessages((list) => list.filter((m) => m.id !== pendingId));
          busyRef.current = false;
          setBusy(false);
          return endSession();
        }
        // Text already on screen stays: deleting a half-written answer the
        // reader was following is worse than leaving it with the failure
        // underneath it.
        if (!started) {
          setMessages((list) => list.filter((m) => m.id !== pendingId));
        } else {
          replace({ kind: "assistant", streaming: false });
        }
        push({ kind: "error", text: (error as Error).message });
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [endSession, push],
  );

  /* ------------------------------ knowledge base ------------------------------ */

  const loadKb = useCallback(async () => {
    const project = currentRef.current;
    setKbError(null);
    if (!project) {
      setKb(null);
      setKbError(translate(langRef.current, "pickFirst"));
      return;
    }
    try {
      setKb(
        await api<DocumentsPayload>(
          `/api/projects/${encodeURIComponent(project.code)}/documents`,
        ),
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 403 && meRef.current) {
        return endSession();
      }
      setKb(null);
      setKbError((error as Error).message);
    }
  }, [endSession]);

  /* ------------------------------ views ------------------------------ */

  const showView = useCallback(
    (next: View) => {
      setView(next);
      viewRef.current = next;
      remember(currentRef.current?.code ?? null, convRef.current, next);
      if (next === "chat" && !convRef.current) void startConversation();
      if (next === "kb") void loadKb();
    },
    [loadKb, remember, startConversation],
  );

  /* ------------------------------ projects ------------------------------ */

  const switchProject = useCallback(
    (next: Project) => {
      setCurrent(next);
      currentRef.current = next;
      setConversation(null);
      convRef.current = null;
      setMessages([]);
      setStarters(false);
      setKb(null);
      setKbError(null);
      setKbFilter("all");
      setKbQuery("");
      setKbPage(0);
      rememberProject(next.code);
      remember(next.code, null, viewRef.current);
      if (viewRef.current === "chat") void startConversation();
      else void loadKb();
    },
    [loadKb, remember, startConversation],
  );

  const confirmProject = useCallback(
    (next: Project) => {
      setPicker({ open: false, required: false });
      const now = currentRef.current;
      if (now && next.code === now.code) return;
      // A conversation is bound to one project for its lifetime, so switching
      // means a new one. Confirm first when there is something to lose.
      const hasTurns = messages.some((m) => m.kind === "user");
      if (
        convRef.current &&
        hasTurns &&
        typeof window !== "undefined" &&
        !window.confirm(translate(langRef.current, "switchWarn"))
      ) {
        return;
      }
      switchProject(next);
    },
    [messages, switchProject],
  );

  /* ------------------------------ entering ------------------------------ */

  const enterApp = useCallback(
    async (account: Account, fresh: boolean) => {
      setMe(account);
      meRef.current = account;
      setMessages([]);
      setStarters(false);
      setCurrent(null);
      currentRef.current = null;
      setConversation(null);
      convRef.current = null;

      const list = await api<Project[]>("/api/projects");
      setProjects(list);

      if (!list.length) {
        clearSession();
        push({ kind: "refusal", text: translate(langRef.current, "noProjects") });
        return;
      }

      // A SIGN-IN always asks: the session is locked to one project, and that
      // is a choice the user makes on purpose each time — never one the page
      // makes from what was used last. A REFRESH is not a sign-in: the user
      // already chose, so the page picks up where they were, and asks only if
      // there is nothing valid to pick up.
      if (fresh) {
        clearSession();
      } else {
        const saved = readSession(account.username);
        const project = saved && list.find((p) => p.code === saved.project);
        if (saved && project) {
          setCurrent(project);
          currentRef.current = project;
          if (saved.conversation) {
            await restoreConversation(saved.conversation, project);
          }
          showView(saved.view);
          return;
        }
        clearSession();
      }
      setPicker({ open: true, required: true });
    },
    [push, restoreConversation, showView],
  );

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
        // One message for a wrong password and an unknown address — the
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
        // Not signed in — the sign-in screen is the one to show.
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
    conversation,
    messages,
    starters,
    busy,
    view,
    loginError,
    picker,
    kb,
    kbError,
    kbFilter,
    kbQuery,
    kbPage,
    setKbFilter,
    setKbQuery,
    setKbPage,
    signIn,
    signOut,
    ask,
    showView,
    openPicker: () => setPicker({ open: true, required: false }),
    closePicker: () => setPicker({ open: false, required: false }),
    confirmProject,
  };
}
