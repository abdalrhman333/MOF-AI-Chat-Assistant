"use client";

import { Fragment } from "react";
import { Icon } from "./Icon";
import { projectName } from "@/shared/lib/display";
import type { Session } from "@/shared/lib/session";
import type { UseCaseTab } from "@/usecases/registry";

/**
 * The left sidebar: the brand, the locked project, and the tab list.
 *
 * The tab list is NOT written here -- it is read from usecases/registry.ts,
 * in the order that file lists. Adding a tab means editing that file and
 * nothing in this one.
 */
export function Sidebar({
  session,
  tabs,
  activeTab,
  onTab,
}: {
  session: Session;
  tabs: UseCaseTab[];
  activeTab: string;
  onTab: (id: string) => void;
}) {
  const { lang, t, current, projects } = session;
  const noProjectsLabel = projects.length ? t("pickFirst") : t("noProjects");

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
        onClick={session.openPicker}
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
        {tabs.map((tab) => {
          // A tab that is not ready carries the grey pill and does nothing
          // when clicked. The design shows counts next to these; they are
          // left off, because nothing in this build produces the numbers.
          if (tab.status === "soon") {
            return (
              <a
                key={tab.id}
                href="#"
                className="agent soon"
                aria-disabled="true"
                onClick={(e) => e.preventDefault()}
              >
                <Icon name={tab.icon} />
                <span className="grow">{tab.label[lang]}</span>
                <span className="soonpill">{t("soon")}</span>
              </a>
            );
          }

          const open = tab.id === activeTab;
          return (
            // A Fragment, not a <div>: `nav` is a flex column with a gap,
            // so wrapping these anchors in an element would collapse the
            // spacing between a tab and its own sub-links.
            <Fragment key={tab.id}>
              <a
                href="#"
                className={`agent${open ? " active" : ""}`}
                id={`nav-${tab.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  onTab(tab.id);
                }}
              >
                <Icon name={tab.icon} />
                <span className="grow">{tab.label[lang]}</span>
              </a>
              {/* A tab's own sub-links, listed only while it is the open one. */}
              {open
                ? (tab.subViews ?? []).map((sub) => (
                    <a
                      key={sub.id}
                      href="#"
                      className={`sub${session.subView === sub.id ? " active" : ""}`}
                      data-view={sub.id}
                      onClick={(e) => {
                        e.preventDefault();
                        session.setSubView(sub.id);
                      }}
                    >
                      {sub.label[lang]}
                    </a>
                  ))
                : null}
            </Fragment>
          );
        })}
      </nav>
    </aside>
  );
}
