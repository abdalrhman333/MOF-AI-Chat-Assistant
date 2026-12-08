/** Shapes the API returns. Nothing here is invented: every field is one the
 *  backend actually sends (Application/backend/api/schemas.py). */

export type Lang = "ar" | "en";

export interface Account {
  username: string;
  full_name_ar: string;
  full_name_en: string;
  short_name_ar: string | null;
  short_name_en: string | null;
}

export interface Project {
  code: string;
  name_ar: string | null;
  name_en: string | null;
  display_name?: string | null;
  status?: string | null;
}

export interface Citation {
  source: string;
  filename?: string | null;
  doc_type?: string | null;
  page?: number | null;
  section?: string | null;
  label?: string | null;
  as_of?: string | null;
}

/** How a reply is SHOWN. The model already decided what it is; the outcome
 *  only picks a colour. */
export type Outcome =
  | "answered"
  | "conversational"
  | "out_of_scope"
  | "rejected_language";

export interface Reply {
  text: string;
  outcome: Outcome | string;
  grounded: boolean;
  citations: Citation[];
  reply_language: string;
  follow_ups?: string[] | null;
}

export interface Turn {
  question: string;
  reply: Reply;
}

export interface Transcript {
  conversation_id: string;
  project_code: string;
  welcome: string | null;
  turns: Turn[];
}

export interface OpenedConversation {
  conversation_id: string;
  welcome: string;
}

export interface ProjectDocument {
  filename: string;
  doc_type: string | null;
  indexing_status: string | null;
}

export interface DocumentsPayload {
  documents: ProjectDocument[];
  last_sync: string | null;
}

/** What a message looks like once it is on screen. The transcript the server
 *  returns and the turns added during this session render through one type,
 *  so a restored conversation and a live one cannot drift apart. */
export type BubbleKind =
  | "user"
  | "assistant"
  | "welcome"
  | "refusal"
  | "error"
  | "pending";

export interface ChatMessage {
  id: string;
  kind: BubbleKind;
  text: string;
  grounded?: boolean;
  citations?: Citation[];
  lang?: string;
  followUps?: string[];
  /** True only for the message currently being streamed. */
  streaming?: boolean;
}
