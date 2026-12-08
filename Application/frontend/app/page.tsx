"use client";

import { Chat } from "@/components/Chat";
import { KnowledgeBase } from "@/components/KnowledgeBase";
import { ProjectPicker } from "@/components/ProjectPicker";
import { SignIn } from "@/components/SignIn";
import { Sidebar } from "@/components/Sidebar";
import { TopBar } from "@/components/TopBar";
import { useEnjaz } from "@/lib/useEnjaz";

/**
 * The whole UI: sign-in, project picker, assistant chat and the knowledge
 * base. One page, no routing — the screens are states of one session, and a
 * URL for each would be a URL that can be reached out of order, with a
 * project the session is not locked to.
 */
export default function Page() {
  const app = useEnjaz();

  if (!app.me) {
    return (
      <SignIn
        lang={app.lang}
        onLang={app.setLang}
        t={app.t}
        error={app.loginError}
        onSubmit={app.signIn}
      />
    );
  }

  const noProjectLabel = app.projects.length ? app.t("pickFirst") : app.t("noProjects");

  return (
    <>
      <section id="app">
        <Sidebar
          lang={app.lang}
          t={app.t}
          current={app.current}
          view={app.view}
          onOpenPicker={app.openPicker}
          onView={app.showView}
          noProjectsLabel={noProjectLabel}
        />
        <main>
          <TopBar
            lang={app.lang}
            onLang={app.setLang}
            t={app.t}
            me={app.me}
            current={app.current}
            noProjectLabel={noProjectLabel}
            onSignOut={app.signOut}
          />
          {app.view === "chat" ? (
            <Chat
              lang={app.lang}
              t={app.t}
              messages={app.messages}
              showStarters={app.starters}
              busy={app.busy}
              onAsk={app.ask}
            />
          ) : (
            <KnowledgeBase
              lang={app.lang}
              t={app.t}
              data={app.kb}
              error={app.kbError}
              filter={app.kbFilter}
              query={app.kbQuery}
              page={app.kbPage}
              onFilter={app.setKbFilter}
              onQuery={app.setKbQuery}
              onPage={app.setKbPage}
            />
          )}
        </main>
      </section>

      {app.picker.open ? (
        <ProjectPicker
          t={app.t}
          projects={app.projects}
          current={app.current}
          required={app.picker.required}
          onClose={app.closePicker}
          onConfirm={app.confirmProject}
        />
      ) : null}
    </>
  );
}
