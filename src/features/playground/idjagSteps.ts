import type { RunStepKey } from "@/app/api/playgroundApi";

/**
 * The built-in agent's walk through Identity Assertion JWT Authorization
 * Grant (ID-JAG, the cross-app access flow). Each step says what happens and
 * why it exists, in plain words.
 */
export interface IdJagStep {
  key: RunStepKey | "call";
  title: string;
  what: string;
  why: string;
  action: string;
}

export const ID_JAG_STEPS: IdJagStep[] = [
  {
    key: "sign_in",
    title: "1. The person signs in to the Notes Assistant",
    what:
      "A sign-in window opens. The person signs in to the Notes Assistant, the app the agent belongs to. AuthSec gives the agent an ID token: proof of who signed in.",
    why:
      "The agent never sees the person's password, and it only gets an ID token for the app they signed in to. It holds no key to the Notes server yet.",
    action: "Sign in",
  },
  {
    key: "id_jag",
    title: "2. The agent asks for an ID-JAG for the Notes server",
    what:
      "The agent hands the ID token back to AuthSec (token exchange) and asks: may I reach the Notes server for this person? AuthSec answers with an ID-JAG, a short-lived pass naming the person, the agent and the Notes server.",
    why:
      "This is where the company decides. The company rule (below) can say no for this agent and app, without the person signing in again and without touching the Notes server.",
    action: "Get an ID-JAG",
  },
  {
    key: "token",
    title: "3. The agent trades the ID-JAG for an access token",
    what:
      "The agent sends the ID-JAG to AuthSec (JWT bearer grant) and gets an access token for the Notes server. The token carries only the scopes the person's role allows.",
    why:
      "The ID-JAG asked for everything; the token keeps what the person may do. Each ID-JAG can be used once, so a stolen one can't be replayed.",
    action: "Get an access token",
  },
  {
    key: "call",
    title: "4. The agent calls Notes tools",
    what:
      "The agent calls the Notes MCP server with the token. The server checks the token on every call: who it's for, the scopes it carries, and whether the person's role still allows them.",
    why:
      "A tool the token's scopes don't cover is refused with 403. Change the person's role below and try again: AuthSec re-checks the role on each call.",
    action: "Call a tool",
  },
  {
    key: "revoke",
    title: "5. Revoke the token",
    what: "The agent's access token is revoked. Any call with it is refused from now on.",
    why: "If an agent misbehaves, you cut it off at once. The person doesn't have to change anything.",
    action: "Revoke",
  },
];

/** Plain words for the OAuth errors the steps can return. */
export function explainRunError(error?: string, description?: string): string {
  switch (error) {
    case "access_denied":
      return description || "The company rule refused this agent for the Notes server.";
    case "invalid_grant":
      return description || "AuthSec refused the grant: it may be used already, expired, or no longer allowed.";
    case "invalid_scope":
      return description || "The person's role allows none of the scopes asked for.";
    case "unsupported_grant_type":
      return "This server doesn't have ID-JAG turned on.";
    default:
      return description || error || "The step failed.";
  }
}
