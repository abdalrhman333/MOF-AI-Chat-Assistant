import { describe, expect, test, vi } from "vitest";
import { ApiError, api, openMessageStream, sse } from "@/shared/lib/api";

function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function streamOf(chunks: string[]): Response {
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

describe("api()", () => {
  test("sends the cookie and never a username", async () => {
    const fetchMock = vi.fn(async () => reply({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    await api("/api/auth/me");

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.credentials).toBe("same-origin");
    expect(JSON.stringify(init)).not.toContain("username");
  });

  test("a 204 comes back as null rather than a parse error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 204 })));
    await expect(api("/api/x")).resolves.toBeNull();
  });

  test("an error carries the server's detail and its status", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ detail: "not yours" }, 403)));
    await expect(api("/api/x")).rejects.toMatchObject({
      message: "not yours",
      status: 403,
    });
  });

  test("a body that is not JSON leaves the status line as the message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html>502</html>", { status: 502 })),
    );
    await expect(api("/api/x")).rejects.toMatchObject({
      message: "HTTP 502",
      status: 502,
    });
  });

  test("a rate limit is worded in the reader's language, not the server's", async () => {
    // The server answers 429 with a code, not prose; showing an English
    // detail string to an Arabic reader is the thing this prevents.
    vi.stubGlobal("fetch", vi.fn(async () => reply({ detail: "Too Many Requests" }, 429)));
    await expect(api("/api/x", { tooFast: "انتظر قليلاً" })).rejects.toMatchObject({
      message: "انتظر قليلاً",
    });
  });

  test("without wording supplied, a 429 keeps the server's detail", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ detail: "slow down" }, 429)));
    await expect(api("/api/x")).rejects.toMatchObject({ message: "slow down" });
  });

  test("the thrown value is an ApiError, so callers can test the status", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({}, 500)));
    await expect(api("/api/x")).rejects.toBeInstanceOf(ApiError);
  });
});

describe("server-sent events", () => {
  async function collect(response: Response) {
    const out: Array<[string, unknown]> = [];
    for await (const event of sse(response)) out.push(event);
    return out;
  }

  test("reads complete events", async () => {
    const events = await collect(
      streamOf(['event: text\ndata: {"text":"hi"}\n\n', "event: done\ndata: {}\n\n"]),
    );
    expect(events).toEqual([
      ["text", { text: "hi" }],
      ["done", {}],
    ]);
  });

  test("an event split across chunks is buffered until it is whole", async () => {
    // Chunks arrive on no particular boundary; this is the case that broke
    // every naive line-by-line reader.
    const events = await collect(
      streamOf(["event: te", 'xt\ndata: {"te', 'xt":"مرحبا"}', "\n\n"]),
    );
    expect(events).toEqual([["text", { text: "مرحبا" }]]);
  });

  test("two events in one chunk both arrive", async () => {
    const events = await collect(
      streamOf(['event: text\ndata: {"text":"a"}\n\nevent: text\ndata: {"text":"b"}\n\n']),
    );
    expect(events).toHaveLength(2);
  });

  test("an event with no data yields null rather than throwing", async () => {
    expect(await collect(streamOf(["event: ping\n\n"]))).toEqual([["ping", null]]);
  });

  test("a trailing partial event is dropped, not half-parsed", async () => {
    expect(await collect(streamOf(['event: text\ndata: {"text":"x"'])))
      .toEqual([]);
  });

  test("a body-less response ends quietly", async () => {
    expect(await collect(new Response(null, { status: 204 }))).toEqual([]);
  });
});

describe("openMessageStream", () => {
  test("posts the question to the conversation's stream route", async () => {
    const fetchMock = vi.fn(async () => streamOf([]));
    vi.stubGlobal("fetch", fetchMock);

    await openMessageStream("abc 123", "ما الميزانية؟");

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    // The token goes in a path segment, so it must be encoded.
    expect(url).toBe("/api/conversations/abc%20123/messages/stream");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    expect(JSON.parse(String(init.body))).toEqual({ text: "ما الميزانية؟" });
  });

  test("a refusal throws before any streaming begins", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ detail: "not yours" }, 403)));
    await expect(openMessageStream("t", "hi")).rejects.toMatchObject({ status: 403 });
  });
});
