import type { DemoDb } from "../demo/db";
import { SAMPLE_APP_ID, SAMPLE_RESOURCE, type SampleAccessToken, type SampleNote } from "./sampleData";

export interface McpCallResult {
  status: number;
  headers?: Record<string, string>;
  body: unknown;
}

const rpc = (id: number, result: unknown) => ({ jsonrpc: "2.0", id, result });
const text = (value: unknown) => ({ content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }] });

function challenge(error: string, description: string, scope?: string): Record<string, string> {
  const parts = [`Bearer resource_metadata="${SAMPLE_RESOURCE}/.well-known/oauth-protected-resource"`, `error="${error}"`, `error_description="${description}"`];
  if (scope) parts.push(`scope="${scope}"`);
  return { "WWW-Authenticate": parts.join(", ") };
}

function logDecision(db: DemoDb, token: SampleAccessToken | undefined, required: string[], permit: boolean, reason?: string) {
  db.m2mLogs.unshift({
    id: `m2m-sample-${Date.now().toString(36)}-${db.m2mLogs.length}`,
    createdAt: new Date().toISOString(),
    workspaceId: db.workspaceId,
    tokenFamily: token ? `tf-${token.jti.slice(0, 10)}` : "tf-none",
    clientId: token?.client_id ?? "unknown",
    subjectType: "user",
    subjectId: token?.sub,
    resourceServerId: SAMPLE_APP_ID,
    pdpEffect: permit ? "permit" : "deny",
    gateEffect: permit ? "permit" : "deny",
    pdpAgrees: true,
    scopesRequested: required.join(" "),
    scopesGranted: permit ? required.join(" ") : "",
    pdpReason: reason,
  });
}

/**
 * The sample MCP server, running in the browser. It enforces what AuthSec's
 * gate enforces in front of a real server: a live, unrevoked token for this
 * resource that carries the scope the tool is mapped to.
 */
export function callSampleTool(db: DemoDb, token: SampleAccessToken | undefined, name: string, args: Record<string, unknown> = {}): McpCallResult {
  const tool = db.tools.find((t) => t.application_id === SAMPLE_APP_ID && t.name === name);
  if (!tool) return { status: 200, body: { jsonrpc: "2.0", id: 1, error: { code: -32602, message: `Unknown tool: ${name}` } } };
  const required = tool.scope_ids.map((id) => db.scopes.find((s) => s.id === id)?.scope_string ?? "").filter(Boolean);

  if (!token) {
    logDecision(db, token, required, false, "no bearer token");
    return { status: 401, headers: challenge("invalid_request", "No access token"), body: { error: "invalid_request" } };
  }
  if (token.revoked) {
    logDecision(db, token, required, false, "token revoked");
    return { status: 401, headers: challenge("invalid_token", "The access token has been revoked"), body: { error: "invalid_token" } };
  }
  if (token.exp * 1000 < Date.now()) {
    logDecision(db, token, required, false, "token expired");
    return { status: 401, headers: challenge("invalid_token", "The access token expired"), body: { error: "invalid_token" } };
  }
  if (token.aud !== SAMPLE_RESOURCE) {
    logDecision(db, token, required, false, "token audience is another resource");
    return { status: 401, headers: challenge("invalid_token", "Token audience does not match this server"), body: { error: "invalid_token" } };
  }
  const held = new Set(token.scope.split(" "));
  const missing = required.filter((s) => !held.has(s));
  if (missing.length) {
    logDecision(db, token, required, false, `missing scope ${missing.join(" ")}`);
    return {
      status: 403,
      headers: challenge("insufficient_scope", `${name} needs ${missing.join(" ")}`, required.join(" ")),
      body: { error: "insufficient_scope" },
    };
  }

  logDecision(db, token, required, true);
  const notes = db.sampleRun?.notes ?? [];
  switch (name) {
    case "list_notes":
      return { status: 200, body: rpc(1, text(notes.map(({ id, title }) => ({ id, title })))) };
    case "get_note": {
      const note = notes.find((n) => n.id === args.id);
      return { status: 200, body: rpc(1, note ? text(note) : { ...text(`No note ${String(args.id)}`), isError: true }) };
    }
    case "create_note": {
      const note: SampleNote = {
        id: `note-${notes.length + 1}`,
        title: String(args.title ?? "Untitled"),
        body: String(args.body ?? ""),
        created_by: token.sub,
        created_at: new Date().toISOString(),
      };
      notes.unshift(note);
      return { status: 200, body: rpc(1, text(note)) };
    }
    case "delete_note": {
      const idx = notes.findIndex((n) => n.id === args.id);
      if (idx >= 0) notes.splice(idx, 1);
      return { status: 200, body: rpc(1, text(idx >= 0 ? `Deleted ${String(args.id)}` : `No note ${String(args.id)}`)) };
    }
    default:
      return { status: 200, body: rpc(1, text("ok")) };
  }
}
