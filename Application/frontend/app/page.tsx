"use client";

import { useState } from "react";
import { AppShell } from "@/shared/components/AppShell";
import { ProjectPicker } from "@/shared/components/ProjectPicker";
import { SignIn } from "@/shared/components/SignIn";
import { useSession } from "@/shared/lib/session";
import { DEFAULT_TAB, TABS, tabById } from "@/usecases/registry";

/**
 * The whole site, in one page.
 *
 * Sign in, lock the session to a project, then show whichever use-case tab
 * is open. There is no routing and no URL per tab on purpose: the session
 * locks to one project, and a URL for each screen is a URL that can be
 * reached out of order, with a project the session is not locked to.
 *
 * Which tabs exist is not decided here -- see usecases/registry.ts.
 */
export default function Page() {
  const session = useSession();
  const [tab, setTab] = useState<string>(DEFAULT_TAB);

  if (!session.me) {
    return (
      <SignIn
        lang={session.lang}
        onLang={session.setLang}
        t={session.t}
        error={session.loginError}
        onSubmit={session.signIn}
      />
    );
  }

  const Screen = tabById(tab).component;

  return (
    <>
      <AppShell session={session} tabs={TABS} activeTab={tab} onTab={setTab}>
        <Screen session={session} />
      </AppShell>

      {session.picker.open ? (
        <ProjectPicker
          t={session.t}
          projects={session.projects}
          current={session.current}
          required={session.picker.required}
          onClose={session.closePicker}
          onConfirm={session.confirmProject}
        />
      ) : null}
    </>
  );
}
