import { vi } from "vitest";
import { translate, type TextKey } from "@/shared/lib/i18n";
import type { Account, Lang, Project } from "@/shared/lib/types";

export const t = (lang: Lang) => (key: TextKey) => translate(lang, key);

export const NOURA: Account = {
  username: "noura.alharbi",
  full_name_ar: "نورة بنت عبدالله الحربي",
  full_name_en: "Noura bint Abdullah Alharbi",
  short_name_ar: "نورة الحربي",
  short_name_en: "Noura Alharbi",
};

export const PROJECTS: Project[] = [
  { code: "PRJ-02", name_ar: "بوابة الخدمات", name_en: "Services Portal" },
  { code: "PRJ-05", name_ar: "إدارة الأداء", name_en: "Performance Management" },
  { code: "PRJ-06", name_ar: "أتمتة الميزانية", name_en: "Budget Automation" },
];

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function sseResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
        controller.close();
      },
    }),
  );
}

/** A tiny router over fetch: a map of path fragments to handlers, so a test
 *  states only the endpoints it cares about and anything else fails loudly
 *  instead of hanging. */
export type Routes = Record<string, (init?: RequestInit) => Response | Promise<Response>>;

export function routeFetch(routes: Routes) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  // Matched on how the url ENDS, longest key first.
  //
  // ⚠️ Substring matching does not work here and the failure is silent:
  // "/api/conversations" is a substring of
  // "/api/conversations/conv-9/messages/stream", so a streaming test
  // quietly received the open-conversation JSON, parsed no events, and
  // asserted against a screen where nothing had happened. Every endpoint
  // in this API is distinguishable by its tail, so that is what is matched.
  const ordered = Object.entries(routes).sort((a, b) => b[0].length - a[0].length);
  const mock = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    for (const [fragment, handler] of ordered) {
      if (url === fragment || url.endsWith(fragment)) return handler(init);
    }
    throw new Error(`no route for ${url}`);
  });
  vi.stubGlobal("fetch", mock);
  return { mock, calls };
}
