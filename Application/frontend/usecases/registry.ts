/**
 * THE TAB LIST. This is the only file you edit to add a use case or switch
 * one on.
 *
 * Each entry is one tab in the left sidebar, in the order written here.
 *
 *   id         a short name, same as your folder under usecases/
 *   icon       one of the icons in shared/components/Icon.tsx
 *   label      the tab's name in Arabic and English
 *   status     "soon" shows the grey "Soon" pill and cannot be opened.
 *              "ready" makes it a real, clickable tab.
 *   component  the screen to show when the tab is open
 *   subViews   optional: the sub-links listed under the tab in the sidebar
 *
 * To add a use case:
 *   1. copy usecases/risk-intel/ to usecases/<your-id>/
 *   2. add an entry below
 *   3. add your stylesheet import to the end of app/globals.css
 * Nothing else in the project needs to change. See STRUCTURE.txt.
 */
import type { ComponentType } from "react";
import type { IconName } from "@/shared/components/Icon";
import type { Session } from "@/shared/lib/session";
import type { Lang } from "@/shared/lib/types";

import { Assistant } from "./assistant";
import { RiskIntel } from "./risk-intel";
import { LessonsEngine } from "./lessons-engine";
import { LessonsLearned } from "./lessons-learned";
import { QualityReview } from "./quality-review";

/** Every use-case screen is handed the session: who is signed in, which
 *  project it is locked to, the language, and the sub-view in the sidebar.
 *  It is never handed another use case's state. */
export interface UseCaseProps {
  session: Session;
}

export interface SubView {
  id: string;
  label: Record<Lang, string>;
}

export interface UseCaseTab {
  id: string;
  icon: IconName;
  label: Record<Lang, string>;
  status: "ready" | "soon";
  component: ComponentType<UseCaseProps>;
  subViews?: SubView[];
}

export const TABS: UseCaseTab[] = [
  {
    id: "risk-intel",
    icon: "target",
    label: { ar: "رادار المخاطر", en: "Risk Radar" },
    status: "soon",
    component: RiskIntel,
  },
  {
    id: "lessons-engine",
    icon: "book",
    label: { ar: "محرك الدروس", en: "Lessons Engine" },
    status: "soon",
    component: LessonsEngine,
  },
  {
    id: "lessons-learned",
    icon: "bulb",
    label: { ar: "المساعد الذكي للدروس المستفادة", en: "Lessons Learned Assistant" },
    status: "soon",
    component: LessonsLearned,
  },
  {
    id: "quality-review",
    icon: "clipboard",
    label: { ar: "مساعد مراجعة الجودة الذكي", en: "Smart Quality Review Assistant" },
    status: "soon",
    component: QualityReview,
  },
  {
    id: "assistant",
    icon: "chat",
    label: { ar: "المساعد الذكي", en: "Smart Assistant" },
    status: "ready",
    component: Assistant,
    subViews: [
      { id: "chat", label: { ar: "المحادثة", en: "Conversation" } },
      { id: "kb", label: { ar: "قاعدة المعرفة", en: "Knowledge base" } },
    ],
  },
];

/** The tab the app opens on: the first one that is actually ready. */
export const DEFAULT_TAB: string =
  TABS.find((tab) => tab.status === "ready")?.id ?? TABS[0]!.id;

export function tabById(id: string): UseCaseTab {
  return TABS.find((tab) => tab.id === id) ?? TABS.find((t) => t.id === DEFAULT_TAB)!;
}
