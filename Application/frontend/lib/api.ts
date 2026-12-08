/**
 * The one way this app talks to the server.
 *
 * It never sends a username. The server establishes identity from a signed
 * session cookie, and a field here would be a field the server must then be
 * trusted to ignore. `credentials: "same-origin"` is the whole auth story:
 * the page and the API are served from one origin precisely so that this
 * stays true without CORS or a relaxed SameSite.
 */

export class ApiError extends Error {
  readonly status: number;
  /** Text already streamed before the failure, where there was any. */
  partial?: string;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export interface ApiOptions extends RequestInit {
  /** Wording for HTTP 429, chosen by the caller in the reader's own
   *  language — the server answers a rate limit with a code, not prose. */
  tooFast?: string;
}

async function failureFor(
  response: Response,
  tooFast?: string,
): Promise<ApiError> {
  let detail = `HTTP ${response.status}`;
  try {
    const body = (await response.json()) as { detail?: string };
    detail = body.detail || detail;
  } catch {
    /* a body that is not JSON leaves the status line as the message */
  }
  if (response.status === 429 && tooFast) detail = tooFast;
  return new ApiError(detail, response.status);
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { tooFast, ...init } = options;
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    ...init,
  });
  if (!response.ok) throw await failureFor(response, tooFast);
  return (response.status === 204 ? null : await response.json()) as T;
}

export type SseEvent = [name: string, data: unknown];

/**
 * Server-Sent Events, parsed off a fetch body.
 *
 * EventSource would be the obvious tool and cannot be used: it only issues
 * GET requests and carries no body, and the question has to be POSTed.
 * Chunks arrive on no particular boundary, so events are buffered until a
 * blank line completes one.
 */
export async function* sse(response: Response): AsyncGenerator<SseEvent> {
  const body = response.body;
  if (!body) return;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let split: number;
    while ((split = buffer.indexOf("\n\n")) !== -1) {
      const block = buffer.slice(0, split);
      buffer = buffer.slice(split + 2);
      let name = "";
      let data = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event: ")) name = line.slice(7);
        else if (line.startsWith("data: ")) data = line.slice(6);
      }
      if (name) yield [name, data ? JSON.parse(data) : null];
    }
  }
}

/** POST a question and get the raw streaming response, or throw. */
export async function openMessageStream(
  conversation: string,
  text: string,
  tooFast?: string,
): Promise<Response> {
  const response = await fetch(
    `/api/conversations/${encodeURIComponent(conversation)}/messages/stream`,
    {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    },
  );
  if (!response.ok) throw await failureFor(response, tooFast);
  return response;
}
