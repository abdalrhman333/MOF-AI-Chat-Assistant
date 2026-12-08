"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./Icon";
import { bothNames } from "@/shared/lib/display";
import { recentProjects } from "@/shared/lib/storage";
import type { Project } from "@/shared/lib/types";
import type { TextKey } from "@/shared/lib/i18n";

/**
 * `required` is the picker shown right after sign-in: there is no session
 * yet, so there is nothing to go back to — no close, no cancel, and nothing
 * pre-selected, so locking the session is always an explicit choice.
 */
export function ProjectPicker({
  t,
  projects,
  current,
  required,
  onClose,
  onConfirm,
}: {
  t: (key: TextKey) => string;
  projects: Project[];
  current: Project | null;
  required: boolean;
  onClose: () => void;
  onConfirm: (project: Project) => void;
}) {
  const [chosen, setChosen] = useState<string | null>(
    required ? null : current?.code ?? projects[0]?.code ?? null,
  );
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
  }, []);

  useEffect(() => {
    if (required) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [required, onClose]);

  // Read once per open: the list's order must not shift under the reader
  // because confirming a choice rewrote the recents.
  const recentCodes = useMemo(() => recentProjects(), []);

  const { recent, rest, empty } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = projects.filter(
      (p) =>
        !q ||
        [p.code, p.name_ar, p.name_en, p.display_name].some((v) =>
          (v || "").toLowerCase().includes(q),
        ),
    );
    const recent = recentCodes
      .map((code) => matches.find((p) => p.code === code))
      .filter((p): p is Project => Boolean(p));
    return {
      recent,
      rest: matches.filter((p) => !recent.includes(p)),
      empty: matches.length === 0,
    };
  }, [projects, query, recentCodes]);

  const row = (project: Project) => (
    <button
      key={project.code}
      className="pick"
      type="button"
      aria-pressed={project.code === chosen}
      onClick={() => setChosen(project.code)}
    >
      <span className="names">
        <small>{project.code}</small>
        <b>{bothNames(project)}</b>
      </span>
      {current && project.code === current.code ? (
        <span className="currentpill">{t("current")}</span>
      ) : null}
      <Icon name="grid" />
    </button>
  );

  return (
    <div
      className="backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget && !required) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true">
        <div className="modalhead">
          <div>
            <h3>{t("pickTitle")}</h3>
            <p className="lead">{t("pickBody")}</p>
          </div>
          {required ? null : (
            <button
              className="iconbtn"
              type="button"
              title={t("close")}
              aria-label={t("close")}
              onClick={onClose}
            >
              <Icon name="x" />
            </button>
          )}
        </div>

        <label className="searchbox">
          <Icon name="search" />
          <input
            ref={input}
            type="search"
            placeholder={t("pickSearch")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>

        <div className="modalbody">
          {empty ? <p className="grouplabel">{t("pickNone")}</p> : null}
          {recent.length ? <p className="grouplabel">{t("recent")}</p> : null}
          {recent.map(row)}
          {rest.length ? <p className="grouplabel">{t("yours")}</p> : null}
          {rest.map(row)}
        </div>

        <div className="modalfoot">
          <span className="hint">{t("pickHint")}</span>
          {required ? null : (
            <button className="btn ghost" type="button" onClick={onClose}>
              {t("cancel")}
            </button>
          )}
          <button
            className="btn"
            type="button"
            disabled={!chosen}
            onClick={() => {
              const next = projects.find((p) => p.code === chosen);
              if (!next) return; // nothing chosen yet: stay open
              onConfirm(next);
            }}
          >
            {t("pickConfirm")}
          </button>
        </div>
      </div>
    </div>
  );
}
