"use client";

import { Icon, type IconName } from "./Icon";
import { projectName } from "@/lib/display";
import type { Lang, Project } from "@/lib/types";
import type { TextKey } from "@/lib/i18n";

/** The other agents. Marked "soon" and carrying no counts, because nothing
 *  produces those numbers — the design shows them, but "what are these 4
 *  risks?" has no answer in this build. */
const SOON: Array<{ icon: IconName; key: TextKey }> = [
  { icon: "target", key: "riskradar" },
  { icon: "book", key: "lessons" },
  { icon: "bulb", key: "lessonsassistant" },
  { icon: "clipboard", key: "qualityassistant" },
];

export function Sidebar({
  lang,
  t,
  current,
  view,
  onOpenPicker,
  onView,
  noProjectsLabel,
}: {
  lang: Lang;
  t: (key: TextKey) => string;
  current: Project | null;
  view: "chat" | "kb";
  onOpenPicker: () => void;
  onView: (next: "chat" | "kb") => void;
  noProjectsLabel: string;
}) {
  return (
    <aside>
      <div className="side-brand">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/logo.svg" alt="وزارة المالية — Ministry of Finance" />
      </div>
      <div className="side-title">{t("platform")}</div>

      <p className="side-label">{t("project")}</p>
      <button
        className="projectbtn"
        id="projectBtn"
        type="button"
        onClick={onOpenPicker}
      >
        <span>
          <b id="projName">
            {current ? projectName(current, lang) : noProjectsLabel}
          </b>
          <small id="projCode">{current ? current.code : "—"}</small>
        </span>
        <Icon name="updown" />
      </button>

      <p className="side-label">{t("agents")}</p>
      <nav>
        {SOON.map((agent) => (
          <a
            key={agent.key}
            href="#"
            className="agent soon"
            aria-disabled="true"
            onClick={(e) => e.preventDefault()}
          >
            <Icon name={agent.icon} />
            <span className="grow">{t(agent.key)}</span>
            <span className="soonpill">{t("soon")}</span>
          </a>
        ))}
        <a
          href="#"
          className="agent active"
          id="navAssistant"
          onClick={(e) => {
            e.preventDefault();
            onView("chat");
          }}
        >
          <Icon name="chat" />
          <span className="grow">{t("assistant")}</span>
        </a>
        <a
          href="#"
          className={`sub${view === "chat" ? " active" : ""}`}
          data-view="chat"
          onClick={(e) => {
            e.preventDefault();
            onView("chat");
          }}
        >
          {t("conversation")}
        </a>
        <a
          href="#"
          className={`sub${view === "kb" ? " active" : ""}`}
          data-view="kb"
          onClick={(e) => {
            e.preventDefault();
            onView("kb");
          }}
        >
          {t("knowledgebase")}
        </a>
      </nav>
    </aside>
  );
}
