import { demoId, KIND, type RiskLevel } from "../demo/db";

/**
 * The provisioned test app: a small notes MCP server with every piece AuthSec
 * manages (tools, scopes, roles, a user, an agent). All ids live in the
 * `KIND.sampleApp` range, so provisioning and removal never touch other rows.
 */
const sid = (n: number) => demoId(KIND.sampleApp, n);

export const SAMPLE_APP_ID = sid(1);
export const SAMPLE_USER_ID = sid(40);
export const SAMPLE_ASSIGNMENT_ID = sid(41);
export const SAMPLE_CLIENT_ROW_ID = sid(50);
export const SAMPLE_CONSENT_ID = sid(60);
export const SAMPLE_WALKTHROUGH_ID = "sample-app";

export const SAMPLE_APP = {
  name: "Sample Notes MCP",
  url: "https://sample-notes.authsec.example",
  path: "/mcp",
} as const;
export const SAMPLE_RESOURCE = `${SAMPLE_APP.url}${SAMPLE_APP.path}`;
export const SAMPLE_ISSUER = "https://sample.authsec.example";

export const SAMPLE_SCOPES: Array<{ id: string; key: string; label: string; description: string; risk: RiskLevel }> = [
  { id: sid(10), key: "notes:read", label: "Read notes", description: "List notes and read their contents", risk: "low" },
  { id: sid(11), key: "notes:write", label: "Write notes", description: "Create and edit notes", risk: "medium" },
  { id: sid(12), key: "notes:delete", label: "Delete notes", description: "Permanently delete notes", risk: "high" },
];

export const SAMPLE_TOOLS: Array<{ id: string; name: string; title: string; description: string; scopes: string[] }> = [
  { id: sid(20), name: "list_notes", title: "List notes", description: "Lists the caller's notes, newest first.", scopes: ["notes:read"] },
  { id: sid(21), name: "get_note", title: "Read a note", description: "Returns one note by id.", scopes: ["notes:read"] },
  { id: sid(22), name: "create_note", title: "Create a note", description: "Creates a note with a title and body.", scopes: ["notes:write"] },
  { id: sid(23), name: "delete_note", title: "Delete a note", description: "Deletes a note by id. Cannot be undone.", scopes: ["notes:delete"] },
];

export const SAMPLE_ROLES: Array<{ id: string; name: string; label: string; description: string; isDefault: boolean; scopes: string[] }> = [
  { id: sid(30), name: "viewer", label: "Viewer", description: "Read-only access, given to every new user", isDefault: true, scopes: ["notes:read"] },
  { id: sid(31), name: "editor", label: "Editor", description: "Reads and writes notes", isDefault: false, scopes: ["notes:read", "notes:write"] },
  { id: sid(32), name: "owner", label: "Owner", description: "Full control, including deleting notes", isDefault: false, scopes: ["notes:read", "notes:write", "notes:delete"] },
];

export const SAMPLE_USER = {
  email: "sam.sample@authsec.example",
  name: "Sam Sample",
  username: "sam.sample",
  role: "editor",
} as const;

export const SAMPLE_AGENT = {
  name: "Sample Notes Agent",
  clientId: "sample-notes-agent-5a7e01",
  software: "sample-notes-agent",
  version: "1.0.0",
} as const;

// ── Live sample run ─────────────────────────────────────────────────────
export type SampleStepId = "authenticate" | "consent" | "idJag" | "toolCall" | "revoke";
export const SAMPLE_STEPS: SampleStepId[] = ["authenticate", "consent", "idJag", "toolCall", "revoke"];

export interface SampleNote {
  id: string;
  title: string;
  body: string;
  created_by: string;
  created_at: string;
}

export interface SampleCall {
  id: string;
  at: string;
  label: string;
  request: unknown;
  status: number;
  response: unknown;
}

export interface SampleAccessToken {
  value: string;
  scope: string;
  aud: string;
  client_id: string;
  sub: string;
  exp: number;
  jti: string;
  revoked: boolean;
}

export interface SampleRunState {
  /**
   * live: the steps run for real against the Playground backend (AuthSec's own
   * sign-in, ID-JAG, token, Notes MCP server) and their results are copied here.
   * simulated: everything happens in the browser. Unset until the first step.
   */
  mode?: "live" | "simulated";
  /** The Playground run behind a live run. */
  liveRunId?: string;
  completed: SampleStepId[];
  idToken?: Record<string, unknown>;
  consentId?: string;
  idJag?: { header: Record<string, unknown>; claims: Record<string, unknown>; raw: string };
  accessToken?: SampleAccessToken;
  calls: SampleCall[];
  notes: SampleNote[];
}
