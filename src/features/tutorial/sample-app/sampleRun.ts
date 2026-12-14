import { recordAudit, type DemoDb } from "../demo/db";
import { callSampleTool } from "./sampleMcpServer";
import { initialSampleRun } from "./provision";
import {
  SAMPLE_AGENT,
  SAMPLE_APP,
  SAMPLE_APP_ID,
  SAMPLE_CLIENT_ROW_ID,
  SAMPLE_CONSENT_ID,
  SAMPLE_ISSUER,
  SAMPLE_RESOURCE,
  SAMPLE_ROLES,
  SAMPLE_STEPS,
  SAMPLE_USER,
  SAMPLE_USER_ID,
  type SampleRunState,
  type SampleStepId,
} from "./sampleData";

const rand = () => Math.random().toString(36).slice(2, 12);
const epoch = () => Math.floor(Date.now() / 1000);

function b64url(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function run(db: DemoDb): SampleRunState {
  if (!db.sampleRun) db.sampleRun = initialSampleRun(new Date().toISOString());
  if (db.sampleRun.mode === "live") throw new Error("This run is live: reset it to run the simulated one.");
  db.sampleRun.mode = "simulated";
  return db.sampleRun;
}

function requireBefore(state: SampleRunState, step: SampleStepId) {
  const idx = SAMPLE_STEPS.indexOf(step);
  const missing = SAMPLE_STEPS.slice(0, idx).find((s) => !state.completed.includes(s));
  if (missing) throw new Error(`Run "${SAMPLE_STEP_LABELS[missing]}" first.`);
}

function complete(state: SampleRunState, step: SampleStepId) {
  if (!state.completed.includes(step)) state.completed.push(step);
}

function record(state: SampleRunState, label: string, request: unknown, status: number, response: unknown) {
  state.calls.push({ id: `call-${state.calls.length + 1}`, at: new Date().toISOString(), label, request, status, response });
}

/** The editor role's scopes: what Sam holds, so what the agent may act with. */
const grantedScopes = () => SAMPLE_ROLES.find((r) => r.name === SAMPLE_USER.role)!.scopes;

export const SAMPLE_STEP_LABELS: Record<SampleStepId, string> = {
  authenticate: "Agent signs the user in",
  consent: "User consents",
  idJag: "AuthSec issues an ID-JAG",
  toolCall: "Agent calls an MCP tool",
  revoke: "Revoke the token",
};

const steps: Record<SampleStepId, (db: DemoDb) => void> = {
  /** Sam signs in through the agent (authorization code + PKCE); AuthSec returns an ID token. */
  authenticate(db: DemoDb): void {
    const state = run(db);
    const iat = epoch();
    state.idToken = {
      iss: SAMPLE_ISSUER,
      sub: SAMPLE_USER_ID,
      aud: SAMPLE_AGENT.clientId,
      email: SAMPLE_USER.email,
      name: SAMPLE_USER.name,
      amr: ["pwd", "otp"],
      auth_time: iat,
      iat,
      exp: iat + 3600,
    };
    const user = db.endUsers.find((u) => u.id === SAMPLE_USER_ID);
    if (user) user.last_login = new Date().toISOString();
    const nextId = (db.authLogs[0]?.id ?? 0) + 1;
    db.authLogs.unshift({
      id: nextId,
      timestamp: new Date().toISOString(),
      requestId: `req-sample-${nextId}`,
      workspaceId: db.workspaceId,
      actorRealm: "end_user",
      userId: SAMPLE_USER.email,
      action: "login",
      status: "success",
      ipAddress: "203.0.113.50",
      userAgent: `${SAMPLE_AGENT.software}/${SAMPLE_AGENT.version}`,
    });
    record(
      state,
      "POST /oauth/token (authorization_code + PKCE)",
      { grant_type: "authorization_code", client_id: SAMPLE_AGENT.clientId, code: `code_${rand()}`, code_verifier: "•••" },
      200,
      { token_type: "Bearer", id_token: `${b64url({ alg: "RS256", typ: "JWT" })}.${b64url(state.idToken)}.demo-signature`, expires_in: 3600 },
    );
    complete(state, "authenticate");
  },

  /** Sam approves what the agent asked for; AuthSec stores that as a consent grant. */
  consent(db: DemoDb): void {
    const state = run(db);
    requireBefore(state, "consent");
    db.consents = db.consents.filter((c) => c.id !== SAMPLE_CONSENT_ID);
    db.consents.unshift({
      id: SAMPLE_CONSENT_ID,
      user_id: SAMPLE_USER_ID,
      client_id: SAMPLE_AGENT.clientId,
      client_name: SAMPLE_AGENT.name,
      resource_server_id: SAMPLE_APP_ID,
      resource_name: SAMPLE_APP.name,
      granted_scopes: grantedScopes(),
      expires_at: new Date(Date.now() + 90 * 86_400_000).toISOString(),
      created_at: new Date().toISOString(),
    });
    state.consentId = SAMPLE_CONSENT_ID;
    recordAudit(db, { action: "consent.grant", resource: "client", resourceId: SAMPLE_CONSENT_ID, method: "POST", path: "/oauth/consent" });
    complete(state, "consent");
  },

  /** The agent trades Sam's ID token for an Identity Assertion JWT Authorization Grant aimed at the notes server. */
  idJag(db: DemoDb): void {
    const state = run(db);
    requireBefore(state, "idJag");
    const iat = epoch();
    const header = { alg: "RS256", typ: "oauth-id-jag+jwt", kid: "sample-demo-key" };
    const claims = {
      iss: SAMPLE_ISSUER,
      sub: SAMPLE_USER_ID,
      aud: SAMPLE_RESOURCE,
      client_id: SAMPLE_AGENT.clientId,
      scope: grantedScopes().join(" "),
      jti: `idjag-${rand()}`,
      iat,
      exp: iat + 300,
    };
    state.idJag = { header, claims, raw: `${b64url(header)}.${b64url(claims)}.demo-signature` };
    record(
      state,
      "POST /oauth/token (token-exchange → ID-JAG)",
      {
        grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
        requested_token_type: "urn:ietf:params:oauth:token-type:id-jag",
        audience: SAMPLE_RESOURCE,
        subject_token: "<id_token>",
        subject_token_type: "urn:ietf:params:oauth:token-type:id_token",
      },
      200,
      { issued_token_type: "urn:ietf:params:oauth:token-type:id-jag", access_token: state.idJag.raw, token_type: "N_A", expires_in: 300 },
    );
    complete(state, "idJag");
  },

  /** The ID-JAG becomes an access token, and the agent calls create_note (allowed) and delete_note (not in its scopes). */
  toolCall(db: DemoDb): void {
    const state = run(db);
    requireBefore(state, "toolCall");
    const claims = state.idJag!.claims;
    state.accessToken = {
      value: `at_${rand()}${rand()}`,
      scope: String(claims.scope),
      aud: SAMPLE_RESOURCE,
      client_id: SAMPLE_AGENT.clientId,
      sub: SAMPLE_USER_ID,
      exp: epoch() + 3600,
      jti: `at-${rand()}`,
      revoked: false,
    };
    record(
      state,
      "POST /oauth/token (jwt-bearer → access token)",
      { grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: "<id-jag>" },
      200,
      { token_type: "Bearer", access_token: state.accessToken.value, scope: state.accessToken.scope, expires_in: 3600 },
    );
    const client = db.clients.find((c) => c.id === SAMPLE_CLIENT_ROW_ID);
    if (client) client.last_token_issued_at = new Date().toISOString();

    const create = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "create_note", arguments: { title: "Hello from the agent", body: "Written through AuthSec." } } };
    const created = callSampleTool(db, state.accessToken, "create_note", create.params.arguments);
    record(state, "MCP tools/call create_note", create, created.status, created.body);

    const del = { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "delete_note", arguments: { id: "note-1" } } };
    const denied = callSampleTool(db, state.accessToken, "delete_note", del.params.arguments);
    record(state, "MCP tools/call delete_note", del, denied.status, { headers: denied.headers, body: denied.body });
    complete(state, "toolCall");
  },

  /** The token is revoked; the agent's next call is refused straight away. */
  revoke(db: DemoDb): void {
    const state = run(db);
    requireBefore(state, "revoke");
    state.accessToken!.revoked = true;
    record(state, "POST /oauth/revoke", { token: "<access_token>", token_type_hint: "access_token" }, 200, {});
    recordAudit(db, { action: "token.revoke", resource: "client", resourceId: SAMPLE_CLIENT_ROW_ID, method: "POST", path: "/oauth/revoke" });
    const retry = { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "list_notes", arguments: {} } };
    const result = callSampleTool(db, state.accessToken, "list_notes");
    record(state, "MCP tools/call list_notes (after revoke)", retry, result.status, { headers: result.headers, body: result.body });
    complete(state, "revoke");
  },

};

export const sampleRun = {
  ...steps,
  /** Runs every step that hasn't run yet, in order. */
  runAll(db: DemoDb): void {
    const state = run(db);
    for (const step of SAMPLE_STEPS) {
      if (!state.completed.includes(step)) steps[step](db);
    }
  },
};

export function isSampleRunComplete(db: DemoDb): boolean {
  return Boolean(db.sampleRun?.completed.includes("revoke"));
}
