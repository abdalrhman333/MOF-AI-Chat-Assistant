"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { LanguageToggle } from "./LanguageToggle";
import { projectName } from "@/shared/lib/display";
import type { Account, Lang, Project } from "@/shared/lib/types";
import type { TextKey } from "@/shared/lib/i18n";

export function TopBar({
  lang,
  onLang,
  t,
  me,
  current,
  noProjectLabel,
  onSignOut,
}: {
  lang: Lang;
  onLang: (next: Lang) => void;
  t: (key: TextKey) => string;
  me: Account;
  current: Project | null;
  noProjectLabel: string;
  onSignOut: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  // Clicking anywhere else, or Escape, puts the menu away.
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("click", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  // First and family name only — "نورة الحربي". The server shortens it, so the
  // rules for doing so (titles, "Abd" compounds, the patronymic chain) live in
  // one place; the full name is still on `me` for anywhere that wants it.
  const full = lang === "ar" ? me.full_name_ar : me.full_name_en;
  const name = (lang === "ar" ? me.short_name_ar : me.short_name_en) || full;

  // The project the session is locked to, on every screen: the one fact the
  // user must never lose sight of while they chat. The title leads with the
  // UI language and the subtitle carries the other one, as in the design.
  const title = current
    ? `${projectName(current, lang)} - ${current.code}`
    : noProjectLabel;
  const alt = current ? (lang === "ar" ? current.name_en : current.name_ar) || "" : "";

  return (
    <div className="topbar">
      <div className="titles">
        <div id="barTitleWrap">
          <h2 id="barTitle">{title}</h2>
          <div className="meta" id="barMeta">
            {alt}
          </div>
        </div>
      </div>
      <button
        className="iconbtn"
        type="button"
        id="bellBtn"
        title={t("notifications")}
        aria-label={t("notifications")}
      >
        <Icon name="bell" />
      </button>
      <LanguageToggle lang={lang} onChange={onLang} />
      <span className="vsep" aria-hidden="true" />
      <div className="userbox">
        <div className="avatarwrap" ref={wrap}>
          <button
            className="avatar"
            type="button"
            id="avatar"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-controls="userMenu"
            title={full || ""}
            // The formal record is no longer on screen, so it becomes the
            // button's label — more use to a screen reader than "account".
            aria-label={full || ""}
            onClick={(event) => {
              event.stopPropagation();
              setMenuOpen((open) => !open);
            }}
          >
            {(name || "?").trim()[0]}
          </button>
          {menuOpen ? (
            <div className="usermenu" id="userMenu" role="menu">
              <button
                className="usermenu-item"
                type="button"
                id="logoutBtn"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onSignOut();
                }}
              >
                <Icon name="logout" flip />
                <span>{t("signout")}</span>
              </button>
            </div>
          ) : null}
        </div>
        <div>
          <b id="whoName">{name}</b>
          <span>{t("rolelabel")}</span>
        </div>
      </div>
    </div>
  );
}
