import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import Page from "@/app/page";
import { SESSION_KEY } from "@/shared/lib/storage";
import { NOURA, PROJECTS, json, routeFetch, sseResponse } from "./helpers";

/** Everything the page needs to get past sign-in and into a conversation. */
function routes(over: Record<string, () => Response | Promise<Response>> = {}) {
  return {
    "/api/auth/me": () => json(NOURA),
    "/api/auth/logout": () => new Response(null, { status: 204 }),
    "/documents": () => json({ documents: [], last_sync: null }),
    "/api/projects": () => json(PROJECTS),
    "/api/conversations": () =>
      json({ conversation_id: "conv-1", welcome: "أهلاً بك يا نورة / Welcome, Noura" }),
    ...over,
  };
}

beforeEach(() => {
  // The picker calls it when a project switch would lose a conversation.
  vi.stubGlobal("confirm", vi.fn(() => true));
});

describe("arriving", () => {
  test("a visitor who is not signed in gets the sign-in screen", async () => {
    routeFetch({ "/api/auth/me": () => json({ detail: "no" }, 403) });
    render(<Page />);
    expect(await screen.findByRole("button", { name: /تسجيل الدخول/ })).toBeInTheDocument();
  });

  test("signing in asks which project, and will not be dismissed", async () => {
    const { mock } = routeFetch(routes({ "/api/auth/me": () => json({}, 403) }));
    routeFetch(
      routes({
        "/api/auth/me": () => json({}, 403),
        "/api/auth/login": () => json(NOURA),
      }),
    );
    render(<Page />);

    await userEvent.type(await screen.findByLabelText(/البريد/), "noura@enjaz.gov.sa");
    await userEvent.type(screen.getByLabelText(/كلمة المرور/), "pw");
    await userEvent.click(screen.getByRole("button", { name: /تسجيل الدخول/ }));

    // A SIGN-IN always asks: locking the session is an explicit choice each
    // time, never one the page makes from what was used last.
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /إلغاء/ })).toBeNull();
    expect(mock).toBeDefined();
  });

  test("a wrong credential says so once, without distinguishing the two cases", async () => {
    routeFetch(
      routes({
        "/api/auth/me": () => json({}, 403),
        "/api/auth/login": () => json({ detail: "forbidden" }, 403),
      }),
    );
    render(<Page />);
    await userEvent.type(await screen.findByLabelText(/البريد/), "x@y.co");
    await userEvent.type(screen.getByLabelText(/كلمة المرور/), "pw");
    await userEvent.click(screen.getByRole("button", { name: /تسجيل الدخول/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("غير صحيحة");
  });

  test("a user with no assigned projects is told, and no picker opens", async () => {
    routeFetch(routes({ "/api/projects": () => json([]) }));
    render(<Page />);
    // Said in the chat as a refusal, and again where a project name would
    // otherwise be — the sidebar button and the top bar.
    const said = await screen.findAllByText("لا توجد مشاريع مسندة إليك.");
    expect(said.length).toBeGreaterThan(0);
    expect(said.some((node) => node.closest(".msg"))).toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("surviving a refresh", () => {
  test("picks up the project and conversation that were saved", async () => {
    window.localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        user: NOURA.username,
        project: "PRJ-05",
        conversation: "conv-9",
        view: "chat",
      }),
    );
    routeFetch(
      routes({
        "/api/conversations/conv-9": () =>
          json({
            conversation_id: "conv-9",
            project_code: "PRJ-05",
            welcome: "أهلاً",
            turns: [
              {
                question: "ما الميزانية؟",
                reply: {
                  text: "الميزانية 12 مليون",
                  outcome: "answered",
                  grounded: true,
                  citations: [{ source: "project_record" }],
                  reply_language: "ar",
                  follow_ups: ["ومتى تنتهي؟"],
                },
              },
            ],
          }),
      }),
    );
    render(<Page />);

    // No picker: the user already chose, so the page resumes where they were.
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await screen.findByText("ما الميزانية؟")).toBeInTheDocument();
    expect(screen.getByText("الميزانية 12 مليون")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ومتى تنتهي؟" })).toBeInTheDocument();
  });

  test("a saved project the user no longer holds is discarded, and the picker opens", async () => {
    // The project list is the server's answer to "still assigned?".
    window.localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ user: NOURA.username, project: "PRJ-99", view: "chat" }),
    );
    routeFetch(routes());
    render(<Page />);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  test("a transcript belonging to another project is not shown under this one", async () => {
    window.localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        user: NOURA.username,
        project: "PRJ-05",
        conversation: "conv-9",
        view: "chat",
      }),
    );
    routeFetch(
      routes({
        "/api/conversations/conv-9": () =>
          json({
            conversation_id: "conv-9",
            project_code: "PRJ-02", // a DIFFERENT project
            welcome: "أهلاً",
            turns: [{ question: "leaked?", reply: { text: "no", outcome: "answered", grounded: false, citations: [], reply_language: "en" } }],
          }),
      }),
    );
    render(<Page />);

    // The guard rejects the transcript, so a FRESH conversation opens in its
    // place. Waiting for that welcome is what makes this test mean anything:
    // asserting the absence of "leaked?" on its own passed even with the
    // guard deleted, because nothing had been restored yet either way.
    expect(await screen.findByText(/Welcome, Noura/)).toBeInTheDocument();
    expect(screen.queryByText("leaked?")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("asking a question", () => {
  async function signedInWith(stream: Response) {
    window.localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ user: NOURA.username, project: "PRJ-02", view: "chat" }),
    );
    routeFetch(routes({ "/messages/stream": () => stream }));
    render(<Page />);
    await screen.findByText(/Welcome, Noura/);
    await userEvent.type(screen.getByLabelText("Message"), "ما هي المخاطر؟{Enter}");
  }

  test("the answer streams in and settles with its citations and suggestions", async () => {
    await signedInWith(
      sseResponse([
        'event: text\ndata: {"text":"أبرز "}\n\n',
        'event: text\ndata: {"text":"المخاطر"}\n\n',
        'event: done\ndata: {"text":"أبرز المخاطر الثلاثة","outcome":"answered","grounded":true,' +
          '"citations":[{"source":"document","doc_type":"Risk Register","page":3}],' +
          '"reply_language":"ar","follow_ups":["من مالكها؟"]}\n\n',
      ]),
    );

    expect(await screen.findByText("أبرز المخاطر الثلاثة")).toBeInTheDocument();
    expect(screen.getByText("سجل المخاطر - ص 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "من مالكها؟" })).toBeInTheDocument();
    // The question the user typed is on screen too.
    expect(screen.getByText("ما هي المخاطر؟")).toBeInTheDocument();
  });

  test("a refusal is styled as one and carries no suggestions back into it", async () => {
    await signedInWith(
      sseResponse([
        'event: done\ndata: {"text":"هذا خارج نطاق المشروع","outcome":"out_of_scope",' +
          '"grounded":false,"citations":[],"reply_language":"ar","follow_ups":[]}\n\n',
      ]),
    );
    const bubble = await screen.findByText("هذا خارج نطاق المشروع");
    expect(bubble.closest(".msg")).toHaveClass("refusal");
  });

  test("an interruption keeps the text already written and says what happened", async () => {
    await signedInWith(
      sseResponse([
        'event: text\ndata: {"text":"الميزانية هي"}\n\n',
        'event: error\ndata: {"detail":"upstream closed"}\n\n',
      ]),
    );
    // Deleting a half-written answer the reader was following is worse than
    // leaving it with the failure underneath it.
    expect(await screen.findByText("الميزانية هي")).toBeInTheDocument();
    expect(screen.getByText("upstream closed")).toBeInTheDocument();
  });

  test("a failure before any text removes the dots rather than leaving them spinning", async () => {
    await signedInWith(json({ detail: "boom" }, 500));
    expect(await screen.findByText("boom")).toBeInTheDocument();
    expect(document.querySelector(".typing")).toBeNull();
  });

  test("an expired session returns to sign-in and says so", async () => {
    await signedInWith(json({ detail: "forbidden" }, 403));
    expect(await screen.findByRole("alert")).toHaveTextContent("انتهت جلستك");
    expect(screen.getByLabelText(/البريد/)).toBeInTheDocument();
  });

  test("a rate limit is worded for the reader, not relayed from the server", async () => {
    await signedInWith(json({ detail: "Too Many Requests" }, 429));
    expect(await screen.findByText(/عدد كبير من الأسئلة/)).toBeInTheDocument();
  });
});

describe("moving between screens", () => {
  test("the knowledge base loads the locked project's documents", async () => {
    window.localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ user: NOURA.username, project: "PRJ-02", view: "chat" }),
    );
    const { calls } = routeFetch(
      routes({
        "/documents": () =>
          json({
            documents: [
              { filename: "charter.pdf", doc_type: "Project Charter", indexing_status: "indexed" },
            ],
            last_sync: "2026-11-08T09:30:00Z",
          }),
      }),
    );
    render(<Page />);
    await screen.findByText(/Welcome, Noura/);

    await userEvent.click(screen.getByText("قاعدة المعرفة", { selector: "a" }));

    expect(await screen.findByText("charter.pdf")).toBeInTheDocument();
    // Scoped to the one project the session is locked to.
    expect(
      calls.some((c) => c.url.includes("/api/projects/PRJ-02/documents")),
    ).toBe(true);
  });

  test("the saved view is restored, not just the project", async () => {
    window.localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ user: NOURA.username, project: "PRJ-02", view: "kb" }),
    );
    routeFetch(
      routes({
        "/documents": () =>
          json({
            documents: [
              { filename: "only.pdf", doc_type: "Meeting Minutes", indexing_status: "indexed" },
            ],
            last_sync: null,
          }),
      }),
    );
    render(<Page />);
    expect(await screen.findByText("only.pdf")).toBeInTheDocument();
  });
});

describe("switching project", () => {
  test("warns before throwing away a conversation that has turns", async () => {
    window.localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        user: NOURA.username,
        project: "PRJ-02",
        conversation: "conv-9",
        view: "chat",
      }),
    );
    routeFetch(
      routes({
        "/api/conversations/conv-9": () =>
          json({
            conversation_id: "conv-9",
            project_code: "PRJ-02",
            welcome: "أهلاً",
            turns: [
              {
                question: "سؤال",
                reply: {
                  text: "جواب",
                  outcome: "answered",
                  grounded: false,
                  citations: [],
                  reply_language: "ar",
                },
              },
            ],
          }),
      }),
    );
    render(<Page />);
    await screen.findByText("سؤال");

    await userEvent.click(screen.getByRole("button", { name: /PRJ-02/ }));
    await userEvent.click(await screen.findByRole("button", { name: /PRJ-05/ }));
    await userEvent.click(screen.getByRole("button", { name: /تقييد الجلسة/ }));

    expect(window.confirm).toHaveBeenCalled();
    // And it is actually thrown away: a new conversation, and not a word of
    // the old project's exchange left under the new project's name.
    expect(await screen.findByText(/Welcome, Noura/)).toBeInTheDocument();
    expect(screen.queryByText("سؤال")).toBeNull();
    expect(screen.queryByText("جواب")).toBeNull();
  });

  test("does not warn when there is nothing to lose", async () => {
    window.localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ user: NOURA.username, project: "PRJ-02", view: "chat" }),
    );
    routeFetch(routes());
    render(<Page />);
    await screen.findByText(/Welcome, Noura/);

    await userEvent.click(screen.getByRole("button", { name: /PRJ-02/ }));
    await userEvent.click(await screen.findByRole("button", { name: /PRJ-06/ }));
    await userEvent.click(screen.getByRole("button", { name: /تقييد الجلسة/ }));

    // Only the welcome is on screen: a confirm here would be noise.
    expect(window.confirm).not.toHaveBeenCalled();
  });

  test("clears the knowledge-base screen too, filter and search included", async () => {
    // Switching project while READING documents is the case the chat tests
    // miss: opening a new conversation clears the transcript by itself, but
    // nothing clears a typed search. Left behind, it filters the new
    // project's documents by the old project's words.
    window.localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ user: NOURA.username, project: "PRJ-02", view: "kb" }),
    );
    routeFetch(
      routes({
        "/PRJ-02/documents": () =>
          json({
            documents: [
              { filename: "old.pdf", doc_type: "Project Charter", indexing_status: "indexed" },
            ],
            last_sync: null,
          }),
        "/PRJ-05/documents": () =>
          json({
            documents: [
              { filename: "new.pdf", doc_type: "Risk Register", indexing_status: "indexed" },
            ],
            last_sync: null,
          }),
      }),
    );
    render(<Page />);
    await screen.findByText("old.pdf");

    const search = screen.getByPlaceholderText("ابحث في الوثائق");
    await userEvent.type(search, "old");
    await waitFor(() => expect(screen.queryByText("old.pdf")).toBeInTheDocument());

    await userEvent.click(screen.getByRole("button", { name: /PRJ-02/ }));
    await userEvent.click(await screen.findByRole("button", { name: /PRJ-05/ }));
    await userEvent.click(screen.getByRole("button", { name: /تقييد الجلسة/ }));

    expect(await screen.findByText("new.pdf")).toBeInTheDocument();
    expect(screen.queryByText("old.pdf")).toBeNull();
    // Asked for again, not reused: clearing the screen unmounts the table and
    // its search box with it, so the element typed into above is a detached
    // node that still carries the old text.
    expect(screen.getByPlaceholderText("ابحث في الوثائق")).toHaveValue("");
  });

  test("choosing the project already in session changes nothing", async () => {
    window.localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ user: NOURA.username, project: "PRJ-02", view: "chat" }),
    );
    const { calls } = routeFetch(routes());
    render(<Page />);
    await screen.findByText(/Welcome, Noura/);
    const before = calls.filter((c) => c.url === "/api/conversations").length;

    await userEvent.click(screen.getByRole("button", { name: /PRJ-02/ }));
    await userEvent.click(screen.getByRole("button", { name: /تقييد الجلسة/ }));

    expect(calls.filter((c) => c.url === "/api/conversations").length).toBe(before);
  });
});

describe("signing out", () => {
  test("returns to sign-in and forgets the saved selection", async () => {
    window.localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ user: NOURA.username, project: "PRJ-02", view: "chat" }),
    );
    routeFetch(routes());
    render(<Page />);
    await screen.findByText(/Welcome, Noura/);

    await userEvent.click(screen.getByRole("button", { name: NOURA.full_name_ar }));
    await userEvent.click(screen.getByRole("menuitem"));

    expect(await screen.findByLabelText(/البريد/)).toBeInTheDocument();
    // The next person to sign in on this browser chooses afresh.
    expect(window.localStorage.getItem(SESSION_KEY)).toBeNull();
  });
});

describe("the language toggle", () => {
  test("turns the document around and relabels the chrome", async () => {
    window.localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ user: NOURA.username, project: "PRJ-02", view: "chat" }),
    );
    routeFetch(routes());
    render(<Page />);
    await screen.findByText(/Welcome, Noura/);

    expect(document.documentElement.dir).toBe("rtl");
    await userEvent.click(screen.getAllByRole("button", { name: "EN" })[0]!);
    await waitFor(() => expect(document.documentElement.dir).toBe("ltr"));
    expect(screen.getByText("Knowledge base")).toBeInTheDocument();
  });
});
