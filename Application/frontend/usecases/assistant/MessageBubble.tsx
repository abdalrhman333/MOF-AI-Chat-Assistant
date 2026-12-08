"use client";

import { Icon } from "@/shared/components/Icon";
import { directionOf } from "@/shared/lib/display";
import { chipText, showsGroundedLine, uniqueCitations } from "./lib/display";
import type { ChatMessage, Lang } from "@/shared/lib/types";
import type { TextKey } from "@/shared/lib/i18n";

/**
 * One message.
 *
 * Everything from the API is rendered as text. React escapes by default, so
 * the old build's rule — never build a markup string at runtime — is now
 * structural rather than a discipline: there is no `innerHTML` anywhere in
 * this app, and document content cannot become markup by accident.
 */
export function MessageBubble({
  lang,
  t,
  message,
  onFollowUp,
}: {
  lang: Lang;
  t: (key: TextKey) => string;
  message: ChatMessage;
  onFollowUp: (text: string) => void;
}) {
  // The dots, before the first character arrives.
  if (message.kind === "pending") {
    return (
      <div className="msg assistant typing">
        <span />
        <span />
        <span />
      </div>
    );
  }

  const citations = uniqueCitations(lang, message.citations || []);
  const grounded = showsGroundedLine(message.grounded, message.citations);
  const followUps = message.followUps || [];
  const wrapped = grounded || citations.length > 0;

  return (
    <div
      className={`msg ${message.kind}`}
      dir={directionOf(message.text, message.lang)}
    >
      {grounded ? (
        <div className="grounded">
          <Icon name="extract" />
          <span>{t("grounded")}</span>
        </div>
      ) : null}

      {wrapped ? <div>{message.text}</div> : message.text}

      {citations.length ? (
        <div className="sources">
          <b>{t("sources")}</b>
          {citations.map((citation, i) => (
            <span className="srcchip" key={i}>
              <Icon name={citation.source === "project_record" ? "record" : "file"} />
              <span>{chipText(lang, citation)}</span>
            </span>
          ))}
        </div>
      ) : null}

      {/* The model's suggestions for what to ask next. A click sends ordinary
          text, so nothing here hands the model a pre-decided intent, and the
          label is rendered as text like everything else. */}
      {followUps.length ? (
        <div className="followups">
          {followUps.map((suggestion, i) => (
            <button key={i} type="button" onClick={() => onFollowUp(suggestion)}>
              {suggestion}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
