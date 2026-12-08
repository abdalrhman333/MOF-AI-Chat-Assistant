"use client";

import type { Session } from "@/shared/lib/session";

/** The placeholder screen a use case shows before it has one of its own.
 *  Copy your tab's folder, keep this until you have something to show. */
export function ComingSoon({
  session,
  title,
}: {
  session: Session;
  title: Record<"ar" | "en", string>;
}) {
  return (
    <div className="pane">
      <div className="chatcard">
        <div className="msgs">
          <div className="msg welcome">
            <b>{title[session.lang]}</b>
            <p>
              {session.lang === "ar"
                ? "هذا الوكيل قيد التطوير. سيظهر هنا عند جاهزيته."
                : "This agent is being built. It will appear here once it is ready."}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
