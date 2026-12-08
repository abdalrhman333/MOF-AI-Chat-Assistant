"use client";

import { ComingSoon } from "@/shared/components/ComingSoon";
import type { UseCaseProps } from "../registry";

/**
 * Lessons Learned Assistant -- not built yet.
 *
 * This folder is yours. Put your screens, your own lib/ and your own
 * styles/ here, and nothing you write can affect another use case.
 * When you have a screen, replace <ComingSoon/> with it and set this tab's
 * status to "ready" in usecases/registry.ts.
 */
export function LessonsLearned({ session }: UseCaseProps) {
  return (
    <ComingSoon
      session={session}
      title={{ ar: "المساعد الذكي للدروس المستفادة", en: "Lessons Learned Assistant" }}
    />
  );
}
