/** What came of a message: sent, or not, with the route's own words if it had any. */
export type Answer = { sent: boolean; reason?: string };

/** Said when the route gave no words of its own, or was never reached. */
export const NOT_SENT = "Not sent. Try again, or email me.";

/** Longest wait for the route before the form says it was not sent. */
const TIMEOUT_MS = 15000;

/**
 * The message on its way lives here and not in the form: a visitor who leaves
 * the page meanwhile has still sent it, and finds the answer on coming back.
 */
let running: Promise<Answer> | null = null;
let unread: Answer | null = null;

export function sendMessage(body: Record<string, string>): Promise<Answer> {
  unread = null;
  const answer = post(body).then((result) => {
    running = null;
    unread = result;
    return result;
  });
  running = answer;
  return answer;
}

/** The message still on its way, if there is one. */
export const onItsWay = () => running;

/** The answer nobody has been shown yet. Asking counts as showing it. */
export function readAnswer(): Answer | null {
  const answer = unread;
  unread = null;
  return answer;
}

async function post(body: Record<string, string>): Promise<Answer> {
  // A stalled request ends as a failure the visitor can act on, not an
  // endless "Sending…".
  const stalled = new AbortController();
  const timer = setTimeout(() => stalled.abort(), TIMEOUT_MS);
  try {
    const response = await fetch("/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: stalled.signal,
      // It also survives the tab being closed.
      keepalive: true,
    });
    if (response.ok) return { sent: true };
    const data = (await response.json().catch(() => null)) as { error?: unknown } | null;
    return { sent: false, reason: typeof data?.error === "string" ? data.error : undefined };
  } catch {
    return { sent: false };
  } finally {
    clearTimeout(timer);
  }
}
