import { useSyncExternalStore } from "react";
import {
  playgroundEndpoints,
  type PlaygroundPerson,
  type PlaygroundRun,
  type PlaygroundState,
  type PlaygroundToolCall,
  type RunStep,
} from "@/app/api/playgroundApi";
import type { AppDispatch } from "@/app/store";
import { recordAudit, type DemoDb } from "../demo/db";
import { notifyDemoChange } from "../demo/state";
import { refreshDemoQueries } from "../refresh";
import { explainRunError } from "@/features/playground/idjagSteps";
import { answerSignInRequests } from "@/features/playground/signInBridge";
import { initialSampleRun } from "./provision";
import {
  SAMPLE_AGENT,
  SAMPLE_APP,
  SAMPLE_APP_ID,
  SAMPLE_CLIENT_ROW_ID,
  SAMPLE_CONSENT_ID,
  SAMPLE_USER,
  SAMPLE_USER_ID,
  type SampleRunState,
  type SampleStepId,
} from "./sampleData";

/**
 * The test app's live run. Each step runs for real against the Playground
 * backend (AuthSec's sign-in and consent pages, a signed ID-JAG, an access
 * token, the hosted Notes MCP server, revocation) as its test person Sam, and
 * what comes back is copied into the tutorial sandbox so the test app's other
 * screens (Consent Grants, Clients, Logs) show what really happened.
 */

const PERSON = "sam" as const;
const SIGN_IN_TIMEOUT_MS = 5 * 60_000;

// ── The Playground calls the run needs ─────────────────────────────────────

export interface PlaygroundPort {
  state(): Promise<PlaygroundState>;
  setRole(role: "editor"): Promise<void>;
  allowAgent(): Promise<void>;
  start(auto: boolean): Promise<{ run: PlaygroundRun; authorize_url: string }>;
  getRun(id: string): Promise<PlaygroundRun>;
  step(id: string, step: "id-jag" | "token" | "revoke"): Promise<PlaygroundRun>;
  call(id: string, tool: string, args?: Record<string, unknown>): Promise<PlaygroundToolCall>;
  wait(ms: number): Promise<void>;
}

export function playgroundPort(dispatch: AppDispatch): PlaygroundPort {
  const e = playgroundEndpoints;
  return {
    state: () => dispatch(e.getPlayground.initiate(undefined, { forceRefetch: true, subscribe: false })).unwrap(),
    setRole: async (role) => void (await dispatch(e.setPlaygroundRole.initiate({ person: PERSON, role })).unwrap()),
    allowAgent: async () => void (await dispatch(e.setPlaygroundAgentAccess.initiate(true)).unwrap()),
    start: (auto) => dispatch(e.startPlaygroundRun.initiate({ person: PERSON, auto })).unwrap(),
    getRun: async (id) => (await dispatch(e.getPlaygroundRun.initiate(id, { forceRefetch: true, subscribe: false })).unwrap()).run,
    step: async (id, step) => (await dispatch(e.playgroundRunStep.initiate({ id, step })).unwrap()).run,
    call: async (id, tool, args) => (await dispatch(e.callPlaygroundTool.initiate({ id, tool, arguments: args ?? {} })).unwrap()).call,
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}

// ── Progress, shared by the Sample run panel and the tour's "Do it for me" ──

interface LiveStatus {
  /** The step running now. */
  busy: SampleStepId | null;
  /** The sign-in page, while the run waits for the person to sign in. */
  signInUrl: string | null;
  error: string | null;
  /** Whether the Playground backend can run the flow (null: not known yet). */
  available: boolean | null;
}

let status: LiveStatus = { busy: null, signInUrl: null, error: null, available: null };
const listeners = new Set<() => void>();
// Bumped by a reset: a run still going stops writing to the sandbox.
let generation = 0;

function setStatus(next: Partial<LiveStatus>) {
  status = { ...status, ...next };
  for (const l of listeners) l();
}

export function useLiveRunStatus(): LiveStatus {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => status,
  );
}

export function setLiveAvailable(available: boolean) {
  if (status.available !== available) setStatus({ available });
}

export function liveAvailable(): boolean {
  return status.available === true;
}

/** Forgets the live run: a step still running stops writing to the sandbox. */
export function cancelLiveRun() {
  generation++;
  setStatus({ busy: null, signInUrl: null, error: null });
}

// ── Copying real results into the sandbox ───────────────────────────────────

function liveState(db: DemoDb): SampleRunState {
  if (!db.sampleRun) db.sampleRun = initialSampleRun(new Date().toISOString());
  if (db.sampleRun.mode === "simulated") throw new Error("This run is simulated: reset it to run the live one.");
  db.sampleRun.mode = "live";
  return db.sampleRun;
}

function complete(state: SampleRunState, step: SampleStepId) {
  if (!state.completed.includes(step)) state.completed.push(step);
}

function record(state: SampleRunState, label: string, request: unknown, status: number, response: unknown) {
  state.calls.push({ id: `call-${state.calls.length + 1}`, at: new Date().toISOString(), label, request, status, response });
}

function failed(step: RunStep | undefined, what: string): Error | null {
  if (!step) return new Error(`AuthSec didn't answer the ${what} step.`);
  if (step.status === "failed") return new Error(explainRunError(step.error, step.error_description));
  return null;
}

/** Sam signed in on AuthSec's page and allowed the agent on its consent screen. */
export function mirrorSignIn(db: DemoDb, run: PlaygroundRun, person?: PlaygroundPerson) {
  const state = liveState(db);
  const step = run.steps.sign_in;
  const err = failed(step, "sign-in");
  if (err) throw err;
  state.liveRunId = run.id;
  state.idToken = step!.claims ?? {};
  const now = new Date().toISOString();

  const user = db.endUsers.find((u) => u.id === SAMPLE_USER_ID);
  if (user) user.last_login = now;
  const nextId = (db.authLogs[0]?.id ?? 0) + 1;
  db.authLogs.unshift({
    id: nextId,
    timestamp: now,
    requestId: `req-sample-${nextId}`,
    workspaceId: db.workspaceId,
    actorRealm: "end_user",
    userId: person?.email ?? SAMPLE_USER.email,
    action: "login",
    status: "success",
    ipAddress: "",
    userAgent: `${SAMPLE_AGENT.software}/${SAMPLE_AGENT.version}`,
  });
  record(state, "AuthSec sign-in (authorization code + PKCE)", step!.request ?? {}, 200, { id_token_claims: step!.claims, how: step!.how });
  complete(state, "authenticate");

  // What Sam allowed on the consent screen is the grant.
  const consent = step!.consent;
  const scopes = consent?.scopes ?? [];
  db.consents = db.consents.filter((c) => c.id !== SAMPLE_CONSENT_ID);
  db.consents.unshift({
    id: SAMPLE_CONSENT_ID,
    user_id: SAMPLE_USER_ID,
    client_id: SAMPLE_AGENT.clientId,
    client_name: SAMPLE_AGENT.name,
    resource_server_id: SAMPLE_APP_ID,
    resource_name: SAMPLE_APP.name,
    granted_scopes: scopes,
    expires_at: consent?.until ?? new Date(Date.now() + 90 * 86_400_000).toISOString(),
    created_at: now,
  });
  state.consentId = SAMPLE_CONSENT_ID;
  record(state, "AuthSec consent screen", { asked_by: SAMPLE_AGENT.name }, 200, consent ?? { choice: "now" });
  recordAudit(db, { action: "consent.grant", resource: "client", resourceId: SAMPLE_CONSENT_ID, method: "POST", path: "/oauth/consent" });
  complete(state, "consent");
}

export function mirrorIdJag(db: DemoDb, run: PlaygroundRun) {
  const state = liveState(db);
  const step = run.steps.id_jag;
  const err = failed(step, "ID-JAG");
  if (err) throw err;
  state.idJag = { header: step!.header ?? {}, claims: step!.claims ?? {}, raw: step!.token_preview ?? "" };
  record(state, "POST /oauth/token (token-exchange → ID-JAG)", step!.request ?? {}, step!.http_status ?? 200, {
    token: step!.token_preview,
    scope: step!.scope ?? step!.asked_scope,
  });
  complete(state, "idJag");
}

export function mirrorToken(db: DemoDb, run: PlaygroundRun) {
  const state = liveState(db);
  const step = run.steps.token;
  const err = failed(step, "access token");
  if (err) throw err;
  const c = step!.claims ?? {};
  state.accessToken = {
    value: step!.token_preview ?? "",
    scope: step!.scope ?? String(c.scope ?? ""),
    aud: String(c.aud ?? ""),
    client_id: String(c.client_id ?? ""),
    sub: String(c.sub ?? ""),
    exp: Number(c.exp ?? 0),
    jti: String(c.jti ?? ""),
    revoked: false,
  };
  record(state, "POST /oauth/token (jwt-bearer → access token)", step!.request ?? {}, step!.http_status ?? 200, {
    token: step!.token_preview,
    scope: step!.scope,
    dropped_by_role: step!.dropped_scopes,
  });
  const client = db.clients.find((x) => x.id === SAMPLE_CLIENT_ROW_ID);
  if (client) client.last_token_issued_at = new Date().toISOString();
}

export function mirrorToolCall(db: DemoDb, call: PlaygroundToolCall, label = `MCP tools/call ${call.tool}`) {
  const state = liveState(db);
  record(state, label, call.request, call.http_status, {
    ...(call.www_authenticate ? { www_authenticate: call.www_authenticate } : {}),
    ...(call.reason ? { reason: call.reason } : {}),
    body: call.response,
  });
}

export function mirrorRevoke(db: DemoDb, run: PlaygroundRun) {
  const state = liveState(db);
  const step = run.steps.revoke;
  const err = failed(step, "revoke");
  if (err) throw err;
  if (state.accessToken) state.accessToken.revoked = true;
  record(state, "POST /oauth/revoke", step!.request ?? {}, step!.http_status ?? 200, {});
  recordAudit(db, { action: "token.revoke", resource: "client", resourceId: SAMPLE_CLIENT_ROW_ID, method: "POST", path: "/oauth/revoke" });
}

function createdNoteId(call: PlaygroundToolCall): string | undefined {
  const text = (call.response as { result?: { content?: { text?: string }[] } } | undefined)?.result?.content?.[0]?.text;
  try {
    return text ? (JSON.parse(text) as { id?: string }).id : undefined;
  } catch {
    return undefined;
  }
}

// ── The steps ───────────────────────────────────────────────────────────────

export interface LiveContext {
  db: DemoDb;
  port: PlaygroundPort;
  /** Called after each change to the sandbox, so the pages refresh. */
  changed: () => void;
}

export function liveContext(db: DemoDb, dispatch: AppDispatch): LiveContext {
  return {
    db,
    port: playgroundPort(dispatch),
    changed: () => {
      notifyDemoChange();
      refreshDemoQueries(dispatch);
    },
  };
}

/**
 * Sam signs in. auto: AuthSec plays Sam's part on its real login and consent
 * pages. Otherwise `popup` (opened from the click) shows them, with Sam's
 * test sign-in offered to the login page.
 */
async function signIn(ctx: LiveContext, gen: number, auto: boolean, popup: Window | null) {
  const st = await ctx.port.state();
  if (!st.id_jag_ready) throw new Error("ID-JAG is turned off on this AuthSec server, so the live run can't get past sign-in.");
  // The tour's story is Sam as an editor with the agent allowed: put the Playground there.
  const sam = st.people.find((p) => p.person === PERSON);
  if (sam && sam.role !== "editor") await ctx.port.setRole("editor");
  if (!st.agent.allowed) await ctx.port.allowAgent();

  const started = await ctx.port.start(auto);
  let run = started.run;
  if (!auto || !run.steps.sign_in) {
    if (popup && !popup.closed) popup.location.href = started.authorize_url;
    setStatus({ signInUrl: started.authorize_url });
    const stop = answerSignInRequests(
      () => popup,
      () => (sam ? { name: sam.name, email: sam.email, password: sam.password } : null),
    );
    try {
      const until = Date.now() + SIGN_IN_TIMEOUT_MS;
      while (!run.steps.sign_in) {
        if (gen !== generation) return;
        if (Date.now() > until) throw new Error("The sign-in wasn't finished within 5 minutes. Run the step again.");
        await ctx.port.wait(1500);
        run = await ctx.port.getRun(run.id);
      }
    } finally {
      stop();
      setStatus({ signInUrl: null });
    }
  }
  if (gen !== generation) return;
  popup?.close();
  mirrorSignIn(ctx.db, run, sam);
}

async function idJag(ctx: LiveContext, gen: number) {
  const id = ctx.db.sampleRun?.liveRunId;
  if (!id) throw new Error("Run the sign-in first.");
  const run = await ctx.port.step(id, "id-jag");
  if (gen === generation) mirrorIdJag(ctx.db, run);
}

/** The ID-JAG becomes an access token; the agent writes a note, then tries to delete it. */
async function toolCall(ctx: LiveContext, gen: number) {
  const id = ctx.db.sampleRun?.liveRunId;
  if (!id) throw new Error("Run the sign-in first.");
  const run = await ctx.port.step(id, "token");
  if (gen !== generation) return;
  mirrorToken(ctx.db, run);
  ctx.changed();

  const created = await ctx.port.call(id, "create_note", { title: "Hello from the agent", body: `Written through AuthSec by ${SAMPLE_AGENT.name}.` });
  if (gen !== generation) return;
  mirrorToolCall(ctx.db, created);
  ctx.changed();

  const noteId = createdNoteId(created);
  const denied = await ctx.port.call(id, "delete_note", noteId ? { id: noteId } : {});
  if (gen !== generation) return;
  mirrorToolCall(ctx.db, denied);
  complete(liveState(ctx.db), "toolCall");
}

async function revoke(ctx: LiveContext, gen: number) {
  const id = ctx.db.sampleRun?.liveRunId;
  if (!id) throw new Error("Run the sign-in first.");
  const run = await ctx.port.step(id, "revoke");
  if (gen !== generation) return;
  mirrorRevoke(ctx.db, run);
  ctx.changed();
  const retry = await ctx.port.call(id, "list_notes");
  if (gen !== generation) return;
  mirrorToolCall(ctx.db, retry, "MCP tools/call list_notes (after revoke)");
  complete(liveState(ctx.db), "revoke");
}

const ORDER: SampleStepId[] = ["authenticate", "idJag", "toolCall", "revoke"];

async function runOne(ctx: LiveContext, step: SampleStepId, gen: number, opts: { auto: boolean; popup: Window | null }) {
  setStatus({ busy: step, error: null });
  try {
    if (step === "authenticate" || step === "consent") await signIn(ctx, gen, opts.auto, opts.popup);
    else if (step === "idJag") await idJag(ctx, gen);
    else if (step === "toolCall") await toolCall(ctx, gen);
    else await revoke(ctx, gen);
  } finally {
    if (gen === generation) {
      ctx.changed();
      setStatus({ busy: null });
    }
  }
}

function report(gen: number, err: unknown): boolean {
  if (gen !== generation) return false;
  const message =
    (err as { data?: { error_description?: string; error?: string } })?.data?.error_description ||
    (err as { data?: { error?: string } })?.data?.error ||
    (err instanceof Error ? err.message : String(err));
  setStatus({ error: message, busy: null, signInUrl: null });
  return false;
}

/**
 * Runs one step for real. For the sign-in, pass the pop-up opened from the
 * click (browsers block one opened later); without it AuthSec signs Sam in itself.
 */
export async function runLiveStep(ctx: LiveContext, step: SampleStepId, popup: Window | null = null): Promise<boolean> {
  if (status.busy) return false;
  const gen = generation;
  try {
    await runOne(ctx, step, gen, { auto: !popup, popup });
    return gen === generation;
  } catch (err) {
    popup?.close();
    return report(gen, err);
  }
}

/** Runs every step not done yet; the sign-in is played by AuthSec itself. */
export async function runLiveAll(ctx: LiveContext): Promise<boolean> {
  if (status.busy) return false;
  const gen = generation;
  try {
    for (const step of ORDER) {
      if (gen !== generation) return false;
      if (ctx.db.sampleRun?.completed.includes(step)) continue;
      await runOne(ctx, step, gen, { auto: true, popup: null });
    }
    return gen === generation;
  } catch (err) {
    return report(gen, err);
  }
}
