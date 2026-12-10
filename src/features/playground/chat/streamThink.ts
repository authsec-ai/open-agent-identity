import type { AIMessage } from "@/app/api/playgroundApi";
import config from "@/config";
import { SessionManager } from "@/utils/sessionManager";

/**
 * Asks the Playground's AI model for the agent's next message, streamed:
 * onText gets the model's words as they come, and the promise resolves with
 * the whole message (its text and any tool calls). The model key stays on
 * the server; this sends only the conversation.
 */
export async function streamThink(
  runId: string,
  messages: AIMessage[],
  onText: (text: string) => void,
  signal?: AbortSignal,
): Promise<{ message: AIMessage; model: string }> {
  const token = SessionManager.getSession()?.token;
  const base = config.VITE_API_URL || "http://localhost:7468";
  let res: Response;
  try {
    res = await fetch(`${base}/authsec/playground/runs/${runId}/think?stream=1`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      credentials: "include",
      body: JSON.stringify({ messages }),
      signal,
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ThinkError("AuthSec isn't reachable. Check the server is running.", 0);
  }
  if (!res.ok || !res.body) {
    const data = (await res.json().catch(() => ({}))) as { error?: string; error_description?: string };
    throw new ThinkError(data.error_description || data.error || `AuthSec answered ${res.status}.`, res.status, data.error);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let cut: number;
    while ((cut = buffer.indexOf("\n\n")) >= 0) {
      const block = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      let event = "message";
      let data = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data += line.slice(5).trim();
      }
      if (!data) continue;
      const payload = JSON.parse(data) as Record<string, unknown>;
      if (event === "text") onText(String(payload.text ?? ""));
      else if (event === "done") return payload as unknown as { message: AIMessage; model: string };
      else if (event === "error") {
        throw new ThinkError(
          String(payload.error_description || payload.error || "The AI model failed."),
          Number(payload.status) || 502,
          payload.error as string | undefined,
        );
      }
    }
  }
  throw new ThinkError("The AI model's answer was cut off.", 502);
}

export class ThinkError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message);
  }
}
