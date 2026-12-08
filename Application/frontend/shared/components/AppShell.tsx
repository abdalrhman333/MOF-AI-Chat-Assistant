"use client";

import type { ReactNode } from "react";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import type { Session } from "@/shared/lib/session";
import type { UseCaseTab } from "@/usecases/registry";

/**
 * The frame every use case sits in: sidebar on one side, top bar above, and
 * the open tab's own screen in the middle.
 *
 * Nothing about any single use case is known here. A tab is handed the
 * session and renders whatever it likes into `children`.
 */
export function AppShell({
  session,
  tabs,
  activeTab,
  onTab,
  children,
}: {
  session: Session;
  tabs: UseCaseTab[];
  activeTab: string;
  onTab: (id: string) => void;
  children: ReactNode;
}) {
  const noProjectLabel = session.projects.length
    ? session.t("pickFirst")
    : session.t("noProjects");

  return (
    <section id="app">
      <Sidebar
        session={session}
        tabs={tabs}
        activeTab={activeTab}
        onTab={onTab}
      />
      <main>
        <TopBar
          lang={session.lang}
          onLang={session.setLang}
          t={session.t}
          me={session.me!}
          current={session.current}
          noProjectLabel={noProjectLabel}
          onSignOut={session.signOut}
        />
        {children}
      </main>
    </section>
  );
}
