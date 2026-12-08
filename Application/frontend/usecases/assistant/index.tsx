"use client";

import { Chat } from "./Chat";
import { KnowledgeBase } from "./KnowledgeBase";
import { useAssistant } from "./lib/useAssistant";
import type { UseCaseProps } from "../registry";

/**
 * UC3 -- the Smart Assistant tab.
 *
 * This is the entry point named in usecases/registry.ts. It decides which of
 * this tab's own screens to show; the sidebar, top bar and project picker
 * around it belong to the shared shell and are not this file's concern.
 */
export function Assistant({ session }: UseCaseProps) {
  const app = useAssistant(session);

  if (session.subView === "kb") {
    return (
      <KnowledgeBase
        lang={session.lang}
        t={session.t}
        data={app.kb}
        error={app.kbError}
        filter={app.kbFilter}
        query={app.kbQuery}
        page={app.kbPage}
        onFilter={app.setKbFilter}
        onQuery={app.setKbQuery}
        onPage={app.setKbPage}
      />
    );
  }

  return (
    <Chat
      lang={session.lang}
      t={session.t}
      messages={app.messages}
      showStarters={app.starters}
      busy={app.busy}
      onAsk={app.ask}
    />
  );
}
