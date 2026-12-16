import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { Chat } from "@/usecases/assistant/Chat";
import { KnowledgeBase } from "@/usecases/assistant/KnowledgeBase";
import { MessageBubble } from "@/usecases/assistant/MessageBubble";
import { ProjectPicker } from "@/shared/components/ProjectPicker";
import { SignIn } from "@/shared/components/SignIn";
import { TopBar } from "@/shared/components/TopBar";
import { rememberProject } from "@/shared/lib/storage";
import type { ChatMessage, ProjectDocument } from "@/shared/lib/types";
import { NOURA, PROJECTS, t } from "./helpers";

const ar = t("ar");
const en = t("en");

/* ------------------------------ sign-in ------------------------------ */

describe("the sign-in screen", () => {
  test("hands the typed credential over once, trimmed", async () => {
    const onSubmit = vi.fn(async () => {});
    render(
      <SignIn lang="en" onLang={() => {}} t={en} error={null} onSubmit={onSubmit} />,
    );

    await userEvent.type(screen.getByLabelText("Work email"), "  noura@enjaz.gov.sa ");
    await userEvent.type(screen.getByLabelText("Password"), "secret");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(onSubmit).toHaveBeenCalledWith("noura@enjaz.gov.sa", "secret");
  });

  test("clears the password once the attempt completes", async () => {
    render(
      <SignIn lang="en" onLang={() => {}} t={en} error={null} onSubmit={async () => {}} />,
    );
    const password = screen.getByLabelText("Password") as HTMLInputElement;
    // Both fields: the form's own checks stop an empty one, so the
    // handler under test would never run.
    await userEvent.type(screen.getByLabelText("Work email"), "noura@enjaz.gov.sa");
    await userEvent.type(password, "secret");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(password.value).toBe(""));
  });

  test("the button is held while the attempt is in flight, so it cannot be sent twice", async () => {
    let release: () => void = () => {};
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    render(
      <SignIn lang="en" onLang={() => {}} t={en} error={null} onSubmit={onSubmit} />,
    );
    await userEvent.type(screen.getByLabelText("Work email"), "a@b.co");
    await userEvent.type(screen.getByLabelText("Password"), "pw");
    const button = screen.getByRole("button", { name: "Sign in" });
    await userEvent.click(button);

    await waitFor(() => expect(button).toBeDisabled());
    expect(onSubmit).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() => expect(button).toBeEnabled());
  });

  test("will not send an empty form, and says why under each field", async () => {
    const onSubmit = vi.fn(async () => {});
    render(
      <SignIn lang="en" onLang={() => {}} t={en} error={null} onSubmit={onSubmit} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getAllByText("This field is required.")).toHaveLength(2);
  });

  test("will not send an address that is not one", async () => {
    const onSubmit = vi.fn(async () => {});
    render(
      <SignIn lang="en" onLang={() => {}} t={en} error={null} onSubmit={onSubmit} />,
    );
    await userEvent.type(screen.getByLabelText("Work email"), "noura.enjaz.gov.sa");
    await userEvent.type(screen.getByLabelText("Password"), "secret");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("Enter a valid email address.")).toBeInTheDocument();
    // The field is marked for a screen reader too, not only in red.
    expect(screen.getByLabelText("Work email")).toHaveAttribute("aria-invalid", "true");
  });

  test("the complaint is in the language the page is in", async () => {
    render(
      <SignIn lang="ar" onLang={() => {}} t={ar} error={null} onSubmit={async () => {}} />,
    );
    await userEvent.click(screen.getByRole("button", { name: /تسجيل الدخول/ }));
    expect(screen.getAllByText("هذا الحقل مطلوب.")).toHaveLength(2);
  });

  test("the complaint goes as soon as the field is being fixed", async () => {
    render(
      <SignIn lang="en" onLang={() => {}} t={en} error={null} onSubmit={async () => {}} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getAllByText("This field is required.")).toHaveLength(2);

    await userEvent.type(screen.getByLabelText("Work email"), "n");
    // The email's complaint goes; the password's stays, because that field
    // has not been touched.
    expect(screen.getAllByText("This field is required.")).toHaveLength(1);
  });

  test("shows the failure it is given, as an alert", () => {
    render(
      <SignIn
        lang="ar"
        onLang={() => {}}
        t={ar}
        error={ar("loginFailed")}
        onSubmit={async () => {}}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("غير صحيحة");
  });

  test("no alert is rendered when there is nothing wrong", () => {
    render(<SignIn lang="ar" onLang={() => {}} t={ar} error={null} onSubmit={async () => {}} />);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("the language toggle says which language is live", async () => {
    const onLang = vi.fn();
    render(<SignIn lang="ar" onLang={onLang} t={ar} error={null} onSubmit={async () => {}} />);
    expect(screen.getByRole("button", { name: "AR" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(screen.getByRole("button", { name: "EN" }));
    expect(onLang).toHaveBeenCalledWith("en");
  });
});

/* ------------------------------ a message ------------------------------ */

const message = (over: Partial<ChatMessage> = {}): ChatMessage => ({
  id: "m1",
  kind: "assistant",
  text: "The approved budget is 12,000,000 SAR.",
  ...over,
});

describe("a message bubble", () => {
  test("renders API text as text, never as markup", () => {
    // Document content is not trusted input. React escapes by default, so
    // this is structural now rather than a discipline — but it is the
    // property the whole design rests on, so it is pinned.
    const { container } = render(
      <MessageBubble
        lang="en"
        t={en}
        message={message({ text: "<img src=x onerror=alert(1)>" })}
        onFollowUp={() => {}}
      />,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
  });

  test("shows the grounded line when a document backs it", () => {
    render(
      <MessageBubble
        lang="en"
        t={en}
        message={message({ grounded: true, citations: [{ source: "document", page: 2 }] })}
        onFollowUp={() => {}}
      />,
    );
    expect(screen.getByText("Drawn from this project's documents")).toBeInTheDocument();
  });

  test("does not show it for the SPM record alone", () => {
    render(
      <MessageBubble
        lang="en"
        t={en}
        message={message({ grounded: true, citations: [{ source: "project_record" }] })}
        onFollowUp={() => {}}
      />,
    );
    expect(screen.queryByText("Drawn from this project's documents")).toBeNull();
    // The chip is still there — the source is cited, just not as a passage.
    expect(screen.getByText("SPM project record")).toBeInTheDocument();
  });

  test("repeated passages from one page produce one chip", () => {
    render(
      <MessageBubble
        lang="en"
        t={en}
        message={message({
          citations: Array.from({ length: 5 }, () => ({
            source: "document",
            doc_type: "Risk Register",
            page: 1,
          })),
        })}
        onFollowUp={() => {}}
      />,
    );
    expect(screen.getAllByText("Risk Register - p. 1")).toHaveLength(1);
  });

  test("a follow-up sends its own text, unchanged", async () => {
    const onFollowUp = vi.fn();
    render(
      <MessageBubble
        lang="ar"
        t={ar}
        message={message({ followUps: ["من هو مالك الخطر؟"] })}
        onFollowUp={onFollowUp}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "من هو مالك الخطر؟" }));
    expect(onFollowUp).toHaveBeenCalledWith("من هو مالك الخطر؟");
  });

  test("an Arabic reply reads right-to-left", () => {
    const { container } = render(
      <MessageBubble
        lang="ar"
        t={ar}
        message={message({ text: "الميزانية المعتمدة", lang: "ar" })}
        onFollowUp={() => {}}
      />,
    );
    expect(container.querySelector(".msg")).toHaveAttribute("dir", "rtl");
  });

  test("the pending bubble is dots and nothing else", () => {
    const { container } = render(
      <MessageBubble
        lang="ar"
        t={ar}
        message={message({ kind: "pending", text: "" })}
        onFollowUp={() => {}}
      />,
    );
    expect(container.querySelector(".typing")).not.toBeNull();
    expect(container.querySelectorAll(".typing span")).toHaveLength(3);
  });
});

/* ------------------------------ the chat screen ------------------------------ */

describe("the chat screen", () => {
  test("the starters are offered before the first question", () => {
    render(
      <Chat lang="ar" t={ar} messages={[]} showStarters busy={false} onAsk={() => {}} />,
    );
    expect(screen.getByRole("button", { name: ar("try1") })).toBeInTheDocument();
  });

  test("a starter is sent as ordinary text", async () => {
    const onAsk = vi.fn();
    render(
      <Chat lang="ar" t={ar} messages={[]} showStarters busy={false} onAsk={onAsk} />,
    );
    await userEvent.click(screen.getByRole("button", { name: ar("try2") }));
    expect(onAsk).toHaveBeenCalledWith(ar("try2"));
  });

  test("they are gone once the conversation has started", () => {
    render(
      <Chat
        lang="ar"
        t={ar}
        messages={[message()]}
        showStarters={false}
        busy={false}
        onAsk={() => {}}
      />,
    );
    expect(screen.queryByRole("button", { name: ar("try1") })).toBeNull();
  });

  test("Enter sends and empties the box; Shift+Enter does not send", async () => {
    const onAsk = vi.fn();
    render(
      <Chat lang="en" t={en} messages={[]} showStarters={false} busy={false} onAsk={onAsk} />,
    );
    const box = screen.getByLabelText("Message");
    await userEvent.type(box, "what is the budget{Shift>}{Enter}{/Shift}");
    expect(onAsk).not.toHaveBeenCalled();
    await userEvent.type(box, "{Enter}");
    expect(onAsk).toHaveBeenCalledWith("what is the budget");
    expect(box).toHaveValue("");
  });

  test("whitespace alone is not a question", async () => {
    const onAsk = vi.fn();
    render(
      <Chat lang="en" t={en} messages={[]} showStarters={false} busy={false} onAsk={onAsk} />,
    );
    await userEvent.type(screen.getByLabelText("Message"), "   {Enter}");
    expect(onAsk).not.toHaveBeenCalled();
  });

  test("the send button is disabled while an answer is being written", () => {
    render(
      <Chat lang="en" t={en} messages={[]} showStarters={false} busy onAsk={() => {}} />,
    );
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  });

  test("the day divider appears only once there is something to date", () => {
    const { rerender, container } = render(
      <Chat lang="en" t={en} messages={[]} showStarters={false} busy={false} onAsk={() => {}} />,
    );
    expect(container.querySelector(".daydiv")).toBeNull();
    rerender(
      <Chat
        lang="en"
        t={en}
        messages={[message()]}
        showStarters={false}
        busy={false}
        onAsk={() => {}}
      />,
    );
    expect(container.querySelector(".daydiv")).not.toBeNull();
  });
});

/* ------------------------------ the top bar ------------------------------ */

describe("the top bar", () => {
  const bar = (lang: "ar" | "en" = "ar", onSignOut = vi.fn()) =>
    render(
      <TopBar
        lang={lang}
        onLang={() => {}}
        t={t(lang)}
        me={NOURA}
        current={PROJECTS[0]!}
        noProjectLabel="—"
        onSignOut={onSignOut}
      />,
    );

  test("greets by first and family name, not the formal record", () => {
    bar("ar");
    expect(screen.getByText("نورة الحربي")).toBeInTheDocument();
    expect(screen.queryByText("نورة بنت عبدالله الحربي")).toBeNull();
  });

  test("the formal name becomes the avatar's label, for a screen reader", () => {
    bar("ar");
    expect(screen.getByRole("button", { name: NOURA.full_name_ar })).toBeInTheDocument();
  });

  test("the locked project is named on screen with its code", () => {
    bar("ar");
    expect(screen.getByRole("heading")).toHaveTextContent("بوابة الخدمات - PRJ-02");
  });

  test("the sign-out menu opens and closes from the avatar", async () => {
    bar("en");
    const avatar = screen.getByRole("button", { name: NOURA.full_name_en });
    expect(screen.queryByRole("menuitem")).toBeNull();
    await userEvent.click(avatar);
    expect(avatar).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("menuitem", { name: /sign out/i })).toBeInTheDocument();
    await userEvent.click(avatar);
    expect(screen.queryByRole("menuitem")).toBeNull();
  });

  test("Escape puts the menu away", async () => {
    bar("en");
    await userEvent.click(screen.getByRole("button", { name: NOURA.full_name_en }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menuitem")).toBeNull();
  });

  test("signing out closes the menu and reports it once", async () => {
    const onSignOut = vi.fn();
    bar("en", onSignOut);
    await userEvent.click(screen.getByRole("button", { name: NOURA.full_name_en }));
    await userEvent.click(screen.getByRole("menuitem", { name: /sign out/i }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menuitem")).toBeNull();
  });
});

/* ------------------------------ the knowledge base ------------------------------ */

const docs: ProjectDocument[] = [
  { filename: "charter.pdf", doc_type: "Project Charter", indexing_status: "indexed" },
  { filename: "risks.xlsx", doc_type: "Risk Register", indexing_status: "failed" },
  { filename: "weekly.docx", doc_type: "Weekly Status Report", indexing_status: null },
  { filename: "budget.pdf", doc_type: "Budget/Financial Report", indexing_status: "indexed" },
  { filename: "minutes.docx", doc_type: "Meeting Minutes", indexing_status: "indexed" },
  { filename: "design.pdf", doc_type: "Software Design Document", indexing_status: "indexed" },
];

function kb(over: Partial<Parameters<typeof KnowledgeBase>[0]> = {}) {
  const props = {
    lang: "en" as const,
    t: en,
    data: { documents: docs, last_sync: "2026-11-08T09:30:00Z" },
    error: null,
    filter: "all" as const,
    query: "",
    page: 0,
    onFilter: vi.fn(),
    onQuery: vi.fn(),
    onPage: vi.fn(),
    ...over,
  };
  return { props, ...render(<KnowledgeBase {...props} />) };
}

describe("the knowledge base", () => {
  test("counts every status on its filter pill", () => {
    kb();
    expect(screen.getByRole("button", { name: "All 6" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Indexed 4" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Failed 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Processing 1" })).toBeInTheDocument();
  });

  test("shows five rows to a page and says so", () => {
    kb();
    expect(screen.getAllByRole("row")).toHaveLength(6); // header + five
    expect(screen.getByText("Showing 1 to 5 of 6")).toBeInTheDocument();
  });

  test("the second page holds the remainder and cannot go further", () => {
    kb({ page: 1 });
    expect(screen.getByText("Showing 6 to 6 of 6")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  test("Previous is disabled on the first page", () => {
    kb();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
  });

  test("choosing a filter resets to the first page", async () => {
    const { props } = kb({ page: 1 });
    await userEvent.click(screen.getByRole("button", { name: "Failed 1" }));
    expect(props.onFilter).toHaveBeenCalledWith("failed");
    expect(props.onPage).toHaveBeenCalledWith(0);
  });

  test("typing a search resets to the first page too", async () => {
    const { props } = kb({ page: 1 });
    await userEvent.type(screen.getByPlaceholderText("Search documents"), "r");
    expect(props.onQuery).toHaveBeenCalled();
    expect(props.onPage).toHaveBeenCalledWith(0);
  });

  test("a search with no matches says so instead of showing an empty table", () => {
    kb({ query: "nothing matches this" });
    expect(screen.getByText("No matching documents.")).toBeInTheDocument();
  });

  test("the sync card reports when data last synced, not when a file changed", () => {
    kb();
    expect(screen.getByText("Last data sync")).toBeInTheDocument();
    expect(screen.getByText(/2026/)).toBeInTheDocument();
  });

  test("a missing sync time says unavailable rather than inventing a date", () => {
    kb({ data: { documents: docs, last_sync: null } });
    expect(screen.getByText("Unavailable")).toBeInTheDocument();
  });

  test("an unreadable sync time is not shown as a date either", () => {
    kb({ data: { documents: docs, last_sync: "not a date" } });
    expect(screen.getByText("Unavailable")).toBeInTheDocument();
  });

  test("an Arabic reader sees translated document types", () => {
    kb({ lang: "ar", t: ar });
    expect(screen.getByText("سجل المخاطر")).toBeInTheDocument();
  });

  test("a failure is shown in place of the table", () => {
    kb({ error: "not yours", data: null });
    expect(screen.getByText("not yours")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  test("each row carries the document's status as a readable word", () => {
    kb({ filter: "failed" });
    const rows = screen.getAllByRole("row");
    expect(within(rows[1]!).getByText("Failed")).toBeInTheDocument();
  });
});

/* ------------------------------ the project picker ------------------------------ */

function picker(over: Partial<Parameters<typeof ProjectPicker>[0]> = {}) {
  const props = {
    t: en,
    projects: PROJECTS,
    current: null,
    required: false,
    onClose: vi.fn(),
    onConfirm: vi.fn(),
    ...over,
  };
  return { props, ...render(<ProjectPicker {...props} />) };
}

describe("the project picker", () => {
  test("after sign-in there is no way out and nothing pre-selected", () => {
    picker({ required: true });
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    // Locking the session is always an explicit choice.
    expect(screen.getByRole("button", { name: "Lock session to project" })).toBeDisabled();
  });

  test("opened later, it can be dismissed and starts on the current project", () => {
    picker({ current: PROJECTS[1]! });
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Lock session to project" })).toBeEnabled();
  });

  test("choosing a project enables the confirm and reports that project", async () => {
    const { props } = picker({ required: true });
    await userEvent.click(screen.getByRole("button", { name: /PRJ-05/ }));
    const confirm = screen.getByRole("button", { name: "Lock session to project" });
    expect(confirm).toBeEnabled();
    await userEvent.click(confirm);
    expect(props.onConfirm).toHaveBeenCalledWith(PROJECTS[1]);
  });

  test("search narrows by code and by either name", async () => {
    picker();
    const box = screen.getByPlaceholderText("Search by project code or name");
    await userEvent.type(box, "budget");
    expect(screen.getByRole("button", { name: /PRJ-06/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /PRJ-02/ })).toBeNull();
  });

  test("a search that matches nothing says so", async () => {
    picker();
    await userEvent.type(
      screen.getByPlaceholderText("Search by project code or name"),
      "zzzz",
    );
    expect(screen.getByText("No matching projects.")).toBeInTheDocument();
  });

  test("recently used projects are listed first, under their own heading", () => {
    rememberProject("PRJ-06");
    picker();
    expect(screen.getByText("Recently used")).toBeInTheDocument();
    const headings = screen.getAllByText(/Recently used|Your projects/);
    expect(headings[0]).toHaveTextContent("Recently used");
  });

  test("the project the session is on is marked as such", () => {
    picker({ current: PROJECTS[0]! });
    expect(screen.getByText("Current session")).toBeInTheDocument();
  });

  test("clicking the backdrop closes it, but not when it is required", async () => {
    const { props, container } = picker();
    await userEvent.click(container.querySelector(".backdrop")!);
    expect(props.onClose).toHaveBeenCalled();

    const required = picker({ required: true });
    await userEvent.click(required.container.querySelectorAll(".backdrop")[1]!);
    expect(required.props.onClose).not.toHaveBeenCalled();
  });

  test("Escape closes it, but not when it is required", async () => {
    const { props } = picker();
    await userEvent.keyboard("{Escape}");
    expect(props.onClose).toHaveBeenCalled();
  });

  test("Escape does nothing on the required picker", async () => {
    const { props } = picker({ required: true });
    await userEvent.keyboard("{Escape}");
    expect(props.onClose).not.toHaveBeenCalled();
  });
});
