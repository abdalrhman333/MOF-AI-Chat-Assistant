"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api, openMessageStream, sse } from "@/shared/lib/api";
import { directionOf } from "@/shared/lib/display";
import { translate } from "@/shared/lib/i18n";
import type { Session } from "@/shared/lib/session";
import type {
  ChatMessage,
  DocumentsPayload,
  OpenedConversation,
  Project,
  Reply,
  Transcript,
} from "@/shared/lib/types";
import { styleFor, type KbFilter } from "./display";

/**
 * Everything the Smart Assistant tab does: the conversation, the streamed
 * answer and the knowledge-base screen.
 *
 * It is handed the shared session and reads from it -- who is signed in,
 * which project the session is locked to, the language, which sub-view the
 * sidebar has highlighted. It never writes to it, apart from telling it
 * which conversation to resume and answering the question "is there
 * anything to lose if the project changes?".
 *
 * Nothing in here is visible to another use case, and nothing in here can
 * break one.
 */
export function useAssistant(session: Session) {
  const [conversation, setConversation] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [starters, setStarters] = useState(false);
  const [busy, setBusy] = useState(false);

  // Kept above the knowledge-base screen rather than inside it, so leaving
  // for the chat and coming back does not silently reset the filter the
  // reader had chosen -- as the single-file build's module globals did.
  const [kb, setKb] = useState<DocumentsPayload | null>(null);
  const [kbError, setKbError] = useState<string | null>(null);
  const [kbFilter, setKbFilter] = useState<KbFilter>("all");
  const [kbQuery, setKbQuery] = useState("");
  const [kbPage, setKbPage] = useState(0);

  // Read inside async flows, where a value captured at render time would be
  // the one from before the flow started. Declared first, so they are in
  // step before the effects below run.
  const langRef = useRef(session.lang);
  const meRef = useRef(session.me);
  const currentRef = useRef(session.current);
  const subViewRef = useRef(session.subView);
  const convRef = useRef(conversation);
  const busyRef = useRef(busy);
  useEffect(() => void (langRef.current = session.lang), [session.lang]);
  useEffect(() => void (meRef.current = session.me), [session.me]);
  useEffect(() => void (currentRef.current = session.current), [session.current]);
  useEffect(() => void (subViewRef.current = session.subView), [session.subView]);
  useEffect(() => void (convRef.current = conversation), [conversation]);
  useEffect(() => void (busyRef.current = busy), [busy]);

  const seq = useRef(0);
  const nextId = () => `m${(seq.current += 1)}`;

  const push = useCallback((message: Omit<ChatMessage, "id">) => {
    const id = nextId();
    setMessages((list) => [...list, { ...message, id }]);
    return id;
  }, []);

  const { endSession, rememberConversation } = session;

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
      rememberConversation(opened.conversation_id);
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
  }, [endSession, push, rememberConversation]);

  const restoreConversation = useCallback(
    async (token: string, project: Project) => {
      try {
        const transcript = await api<Transcript>(
          `/api/conversations/${encodeURIComponent(token)}`,
        );
        // Never show one project's exchange under another project's name.
        // The project comes from the session, which is the only thing that
        // decides what this browser is locked to.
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
            // settles. The final text wins over what was streamed -- they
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

  /* --------------------- following the session's project --------------------- */

  const forget = useCallback(() => {
    setConversation(null);
    convRef.current = null;
    setMessages([]);
    setStarters(false);
    setKb(null);
    setKbError(null);
    setKbFilter("all");
    setKbQuery("");
    setKbPage(0);
  }, []);

  const lastProject = useRef<string | null>(null);
  const usedSaved = useRef(false);

  /**
   * The one place this tab decides what to show.
   *
   * It runs when the locked project changes -- a sign-in, a switch, a sign-out
   * -- and when the sidebar moves between this tab's sub-views. A changed
   * project throws everything away first: nothing from one project may ever
   * appear under another.
   */
  useEffect(() => {
    const project = session.current;
    const code = project?.code ?? null;
    const changedProject = lastProject.current !== code;
    lastProject.current = code;
    currentRef.current = project;

    let cancelled = false;
    void (async () => {
      if (changedProject) forget();
      if (!project) return;

      if (changedProject) {
        // A refresh, not a sign-in: reopen the conversation that was saved,
        // once. It is checked against the locked project inside
        // restoreConversation before a word of it is shown.
        const saved = session.restored;
        // `saved.project === code` is belt and braces: the session only hands
        // over a saved record whose project it has locked to, so no test can
        // reach the mismatch. Deleting it fails nothing -- the guarantee is
        // enforced inside restoreConversation, against the transcript the
        // server actually returned, which is where a test does catch it.
        if (saved && !usedSaved.current && saved.project === code) {
          usedSaved.current = true;
          if (saved.conversation) {
            await restoreConversation(saved.conversation, project);
            if (cancelled) return;
          }
        }
      }

      if (session.subView === "kb") await loadKb();
      else if (!convRef.current) await startConversation();
    })();

    return () => {
      cancelled = true;
    };
    // Deliberately only these two: the callbacks are stable, and listing the
    // whole session would reopen the conversation on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.current, session.subView]);

  /* ------------------ answering the session's leaving question ------------------ */

  useEffect(() => {
    // A conversation is bound to one project for its lifetime, so switching
    // means a new one. Confirm first when there is something to lose.
    session.setLeaveGuard(() => {
      const hasTurns = messages.some((m) => m.kind === "user");
      if (!convRef.current || !hasTurns) return true;
      if (typeof window === "undefined") return true;
      return window.confirm(translate(langRef.current, "switchWarn"));
    });
    return () => session.setLeaveGuard(null);
  }, [messages, session.setLeaveGuard]);

  // A user with no assigned project has nothing to talk about. Said once, on
  // screen, rather than pushed into the transcript as if it were a reply.
  const shown: ChatMessage[] =
    session.projects.length === 0
      ? [{ id: "noprojects", kind: "refusal", text: session.t("noProjects") }]
      : messages;

  return {
    conversation,
    messages: shown,
    starters,
    busy,
    ask,
    kb,
    kbError,
    kbFilter,
    kbQuery,
    kbPage,
    setKbFilter,
    setKbQuery,
    setKbPage,
  };
}
