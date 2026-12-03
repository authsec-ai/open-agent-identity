import type { SDKManifestStatusResponse } from "@/app/api/setupWizardApi";

/**
 * What AuthSec has heard from the SDK in the person's server. The SDK checks in
 * (sends its tool list) when it starts with its settings; every attempt is
 * recorded, including a wrong secret.
 */
export type ServerSignal =
  | { kind: "waiting" }
  | { kind: "connected"; toolCount: number | null; at: string }
  | { kind: "rejected"; at: string }
  | { kind: "failed"; at: string; reason: string };

const FAILURE_TEXT: Record<string, string> = {
  invalid_payload: "AuthSec couldn't read the tool list it sent.",
  empty_tool_list: "It sent an empty tool list. Add at least one tool to your server.",
  server_error: "AuthSec had a problem saving its tool list. Restart your server to try again.",
};

export function serverSignal(status: SDKManifestStatusResponse | undefined): ServerSignal {
  const attempt = status?.last_attempt ?? null;
  const success = status?.last_success ?? null;
  const attemptIsLatest = attempt && (!success || attempt.attempted_at > success.attempted_at);

  if (attempt && attemptIsLatest && attempt.status !== "success") {
    if (attempt.status === "auth_failed") return { kind: "rejected", at: attempt.attempted_at };
    return {
      kind: "failed",
      at: attempt.attempted_at,
      reason: FAILURE_TEXT[attempt.status] ?? attempt.reason ?? "Its last check-in didn't go through.",
    };
  }
  if (success) return { kind: "connected", toolCount: success.tool_count ?? null, at: success.attempted_at };
  return { kind: "waiting" };
}
