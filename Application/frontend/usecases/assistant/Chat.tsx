"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/shared/components/Icon";
import { MessageBubble } from "./MessageBubble";
import { formatDate } from "@/shared/lib/display";
import type { ChatMessage, Lang } from "@/shared/lib/types";
import type { TextKey } from "@/shared/lib/i18n";

const STARTERS: TextKey[] = ["try1", "try2", "try3"];

export function Chat({
  lang,
  t,
  messages,
  showStarters,
  busy,
  onAsk,
}: {
  lang: Lang;
  t: (key: TextKey) => string;
  messages: ChatMessage[];
  /** Fixed starters, shown before the first question only — there is no
   *  answer yet for the model to suggest anything from. */
  showStarters: boolean;
  busy: boolean;
  onAsk: (text: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const view = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  // Follow the answer as it is written.
  useEffect(() => {
    const node = view.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages]);

  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    if (box.current) box.current.style.height = "auto";
    onAsk(text);
  };

  return (
    <div className="pane" id="chatPane">
      <div className="chatcard">
        <div id="chatView" role="log" aria-live="polite" ref={view}>
          {messages.length ? (
            <div className="daydiv">{`${t("today")} : ${formatDate(lang, new Date())}`}</div>
          ) : null}
          {messages.map((message) => (
            <MessageBubble
              key={message.id}
              lang={lang}
              t={t}
              message={message}
              onFollowUp={onAsk}
            />
          ))}
        </div>

        {showStarters ? (
          <div className="chips" id="chips">
            {STARTERS.map((key) => (
              <button key={key} type="button" onClick={() => onAsk(t(key))}>
                {t(key)}
              </button>
            ))}
          </div>
        ) : null}

        <form
          className="composer"
          id="composer"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <textarea
            id="q"
            rows={1}
            aria-label="Message"
            ref={box}
            placeholder={t("placeholder")}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              const node = event.target;
              node.style.height = "auto";
              node.style.height = `${Math.min(node.scrollHeight, 150)}px`;
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit();
              }
            }}
          />
          <button type="submit" id="sendBtn" title={t("send")} aria-label={t("send")} disabled={busy}>
            <Icon name="send" flip />
          </button>
        </form>
      </div>
    </div>
  );
}
