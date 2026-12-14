import { useSyncExternalStore } from "react";
import {
  playgroundEndpoints,
  type PlaygroundRun,
  type PlaygroundServer,
  type PlaygroundToolCall,
  type RunServer,
  type ServerStepKey,
} from "@/app/api/playgroundApi";
import { baseApi } from "@/app/api/baseApi";
import { consentGrantsApi } from "@/app/api/consentGrantsApi";
import type { OAuthConsentGrant } from "@/app/api/types/scopeMatrix";
import type { AppDispatch } from "@/app/store";
import { explainRunError } from "@/features/playground/idjagSteps";
import { answerSignInRequests } from "@/features/playground/signInBridge";

/**
 * The guided tour's live run on the Playground's sample MCP server, a real
 * app in Applications. It follows the same path as the Playground chat:
 *
 *   Sam signs in (AuthSec's login + consent pages)
 *   → the agent registers with the server and asks for an ID-JAG and a token
 *   → AuthSec refuses the token until an admin approves the agent in the app's
 *     Connections tab (an access request, like any new agent)
 *   → after approval: token, MCP handshake, the tools the agent may use, and
 *     Sam's consent recorded on the server (its Consent Grants tab)
 *   → tool calls checked against Sam's role
 *   → revoking that consent cancels the agent's token: its next call is refused.
 *
 * Module state, so the tour card and the Test tab share one run while the
 * person moves between the app's tabs.
 */

const PERSON = "sam" as const;
const SIGN_IN_TIMEOUT_MS = 5 * 60_000;
const APPROVAL_POLL_MS = 3000;

export interface RealTourState {
  /** The sample server (its id is the application's id). */
  server: PlaygroundServer | null;
  run: PlaygroundRun | null;
  calls: PlaygroundToolCall[];
  /** What's running now, in a few words. */
  busy: string | null;
  error: string | null;
  /** The login page, while waiting for Sam to sign in. */
  signInUrl: string | null;
  /** The agent was held for approval at some point in this run. */
  neededApproval: boolean;
  /** Sam's test sign-in, shown while the login page is open. */
  sam: { name: string; email: string; password: string } | null;
  /** Sam's consent grant on the sample server, recorded when the agent got its token. */
  grant: OAuthConsentGrant | null;
  /** After the consent was revoked, the agent tried a call again (refused). */
  triedAfterRevoke: boolean;
}

const initial: RealTourState = {
  server: null,
  run: null,
  calls: [],
  busy: null,
  error: null,
  signInUrl: null,
  neededApproval: false,
  sam: null,
  grant: null,
  triedAfterRevoke: false,
};
let state: RealTourState = initial;
let version = 0;
const listeners = new Set<() => void>();
// Bumped on reset: work still running for the old run stops.
let generation = 0;

function set(next: Partial<RealTourState>) {
  state = { ...state, ...next };
  version++;
  for (const l of listeners) l();
}

export const subscribeRealTour = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const realTourVersion = () => version;
export const getRealTour = () => state;
export function useRealTour(): RealTourState {
  return useSyncExternalStore(subscribeRealTour, () => state);
}

// ── What the run has reached ──────────────────────────────────────────────

const serverRun = (s: RealTourState = state): RunServer | undefined => (s.server ? s.run?.servers?.[s.server.id] : undefined);

export const signedIn = (s: RealTourState = state) => s.run?.steps.sign_in?.status === "done";
/** AuthSec is holding the token until an admin approves the agent. */
export const waitingForApproval = (s: RealTourState = state) => {
  const rs = serverRun(s);
  if (!signedIn(s) || !rs || rs.has_token || rs.steps.revoke?.status === "done") return false;
  const tok = rs.steps.token;
  return (tok?.status === "failed" && tok.error === "access_pending") || (!!tok && s.server?.approval === "pending_approval");
};
/** Token in hand and the MCP handshake done: the agent can use the server. */
export const connected = (s: RealTourState = state) => {
  const rs = serverRun(s);
  return !!rs?.has_token && rs.steps.discover?.status === "done" && rs.steps.revoke?.status !== "done";
};
/** Sam's consent on this server was revoked (in its Consent Grants tab), or the token itself. */
export const consentRevoked = (s: RealTourState = state) => !!s.grant?.revoked_at;
export const revoked = (s: RealTourState = state) => consentRevoked(s) || serverRun(s)?.steps.revoke?.status === "done";
export const tokenScopes = (s: RealTourState = state) => (serverRun(s)?.steps.token?.scope ?? "").split(" ").filter(Boolean);
export const serverTools = (s: RealTourState = state) => serverRun(s)?.tools ?? [];
/** Past the approval gate: the agent got its token (whether or not it had to wait). */
export const approved = (s: RealTourState = state) => connected(s) || revoked(s);

// ── Backend calls ───────────────────────────────────────────────────────────

let dispatchRef: AppDispatch | null = null;
const api = () => {
  if (!dispatchRef) throw new Error("The tour isn't connected to the app yet.");
  const d = dispatchRef;
  const e = playgroundEndpoints;
  return {
    state: () => d(e.getPlayground.initiate(undefined, { forceRefetch: true, subscribe: false })).unwrap(),
    servers: async () => (await d(e.getPlaygroundServers.initiate(undefined, { forceRefetch: true, subscribe: false })).unwrap()).servers,
    setRole: (server: string, roleId: string) => d(e.setPlaygroundServerRole.initiate({ server, person: PERSON, roleId })).unwrap(),
    allow: (server: string) => d(e.setPlaygroundServerAgentAccess.initiate({ server, allowed: true })).unwrap(),
    // The tour always shows the consent screen: Sam's earlier consent is forgotten first.
    start: (auto: boolean) => d(e.startPlaygroundRun.initiate({ person: PERSON, auto, askConsent: true })).unwrap(),
    getRun: async (id: string) => (await d(e.getPlaygroundRun.initiate(id, { forceRefetch: true, subscribe: false })).unwrap()).run,
    step: async (id: string, server: string, step: ServerStepKey) => (await d(e.playgroundServerStep.initiate({ id, server, step })).unwrap()).run,
    call: async (id: string, server: string, tool: string, args: Record<string, unknown>) =>
      (await d(e.callPlaygroundServerTool.initiate({ id, server, tool, arguments: args })).unwrap()).call,
    grants: async (server: string) =>
      (
        await d(
          consentGrantsApi.endpoints.listAdminConsentGrants.initiate({ rs_id: server }, { forceRefetch: true, subscribe: false }),
        ).unwrap()
      ).consent_grants ?? [],
    revokeGrant: (grantId: string) => d(consentGrantsApi.endpoints.revokeAdminConsentGrant.initiate(grantId)).unwrap(),
  };
};

export function bindRealTour(dispatch: AppDispatch) {
  dispatchRef = dispatch;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function errorText(err: unknown): string {
  const data = (err as { data?: { error_description?: string; error?: string } })?.data;
  return data?.error_description || data?.error || (err instanceof Error ? err.message : "Something went wrong.");
}

/** Runs one action; errors land in the panel, and a reset run is left alone. */
async function guarded(label: string, fn: (gen: number) => Promise<void>) {
  if (state.busy) return;
  const gen = generation;
  set({ busy: label, error: null });
  try {
    await fn(gen);
  } catch (err) {
    if (gen === generation) set({ error: errorText(err) });
  } finally {
    if (gen === generation) set({ busy: null, signInUrl: null });
  }
}

/** Picks up the sample server (and refreshes it). Null when the Playground has none. */
export async function loadSampleServer(): Promise<PlaygroundServer | null> {
  const servers = await api().servers();
  const server = servers.find((s) => s.sample) ?? null;
  set({ server });
  return server;
}

/** Sam's role on the server (assigned in its Access tab), or null. */
export function samRole(s: RealTourState = state) {
  const id = s.server?.people[PERSON] ?? "none";
  return id === "none" ? null : (s.server?.roles.find((r) => r.id === id) ?? null);
}

/** What Sam allowed on AuthSec's consent screen at sign-in. */
export const samConsent = (s: RealTourState = state) => s.run?.steps.sign_in?.consent;

/** Gives Sam the Editor role, for "Do it for me" on the Access step. */
export async function assignSamEditor() {
  const server = state.server ?? (await loadSampleServer());
  if (!server) return;
  const editor = server.roles.find((r) => r.name.toLowerCase() === "editor") ?? server.roles[0];
  if (editor) await api().setRole(server.id, editor.id);
  await loadSampleServer();
}

/** Loads the server and Sam's test sign-in, so the tour can name Sam before the run. */
export async function loadTourContext() {
  const [, st] = await Promise.all([loadSampleServer(), api().state()]);
  const p = st.people.find((x) => x.person === PERSON);
  if (p) set({ sam: { name: p.name, email: p.email, password: p.password } });
}

const newest = (g: OAuthConsentGrant) => Date.parse((g as { updated_at?: string }).updated_at ?? g.created_at) || 0;

/**
 * Sam's consent on the sample server. AuthSec records it when the agent gets
 * its token, so it's only looked for once the agent is past approval; from
 * then on the same grant is re-read (a revoke in Consent Grants shows here).
 */
export async function loadGrant(): Promise<OAuthConsentGrant | null> {
  const server = state.server;
  if (!server || (!state.grant && !connected())) return state.grant;
  const all = await api().grants(server.id);
  const grant = state.grant
    ? (all.find((g) => g.id === state.grant!.id) ?? state.grant)
    : ([...all].sort((a, b) => newest(b) - newest(a))[0] ?? null);
  set({ grant });
  // The app's Consent Grants tab may have loaded its list earlier.
  dispatchRef?.(baseApi.util.invalidateTags([{ type: "ConsentGrant", id: "LIST" }]));
  return grant;
}

/** Once the consent is revoked, the agent tries the server again: AuthSec cancelled its token. */
async function tryAfterRevoke() {
  if (!consentRevoked() || state.triedAfterRevoke || state.busy) return;
  set({ triedAfterRevoke: true });
  await guarded("Consent revoked: the agent tries again", async (gen) => {
    const run = state.run;
    const server = state.server;
    if (!run || !server) return;
    const listTool = serverTools().find((t) => /list/.test(t.name))?.name ?? serverTools()[0]?.name;
    if (!listTool) return;
    const res = await api().call(run.id, server.id, listTool, {});
    if (gen === generation) set({ calls: [res, ...state.calls].slice(0, 10) });
  });
}

/** Re-reads Sam's consent; if it was revoked in Consent Grants, shows the agent's next call refused. */
export async function checkGrant() {
  if (!dispatchRef || (!connected() && !state.grant)) return;
  await loadGrant();
  await tryAfterRevoke();
}

/** Revokes Sam's consent on the server, as the Consent Grants tab's Revoke does ("Do it for me"). */
export function revokeSamConsent() {
  return guarded("Revoking Sam's consent", async (gen) => {
    const grant = state.grant ?? (await loadGrant());
    if (gen !== generation) return;
    if (!grant) throw new Error("There's no consent from Sam on this server yet: approve the agent first.");
    if (!grant.revoked_at) await api().revokeGrant(grant.id);
    if (gen !== generation) return;
    await loadGrant();
  }).then(tryAfterRevoke);
}

// Role changes are made on the Access tab: the tour re-reads the server while it runs.
let watchTimer: number | null = null;
export function watchServer(active: () => boolean) {
  if (watchTimer !== null) return;
  watchTimer = window.setInterval(() => {
    if (!active()) {
      window.clearInterval(watchTimer!);
      watchTimer = null;
      return;
    }
    if (document.hidden || !dispatchRef) return;
    void loadSampleServer().catch(() => undefined);
    // Consent is revoked on the Consent Grants tab: notice it, then show the refused call.
    void checkGrant().catch(() => undefined);
  }, 4000);
}

/** The company rule must allow the agent; Sam's role is the person's own choice (the Access step). */
async function prepareServer(server: PlaygroundServer) {
  if ((server.people[PERSON] ?? "none") === "none") {
    throw new Error(`Sam has no role on ${server.name} yet. Assign one in its Access tab first: that role decides what the agent may do.`);
  }
  if (!server.agent_allowed) await api().allow(server.id);
}

/** ID token → ID-JAG → access token. Leaves the run holding AuthSec's answer. */
async function getToken(runId: string, serverId: string, gen: number) {
  const jag = await api().step(runId, serverId, "id_jag");
  if (gen !== generation) return;
  set({ run: jag });
  const j = jag.servers?.[serverId]?.steps.id_jag;
  if (j?.status !== "done") throw new Error(explainRunError(j?.error, j?.error_description));
  const tok = await api().step(runId, serverId, "token");
  if (gen !== generation) return;
  set({ run: tok });
}

/** After the token: open the MCP session, list the tools, and pick up Sam's consent on the server. */
async function discover(runId: string, serverId: string, gen: number) {
  const r = await api().step(runId, serverId, "discover");
  if (gen !== generation) return;
  set({ run: r });
  const d = r.servers?.[serverId]?.steps.discover;
  if (d?.status !== "done") throw new Error(d?.error_description || "The server didn't answer the MCP handshake.");
  await loadGrant().catch(() => undefined);
}

/** Registers the agent and asks for a token; held for approval, it waits for the admin. */
async function connect(runId: string, server: PlaygroundServer, gen: number) {
  if (server.approval !== "approved") {
    const r = await api().step(runId, server.id, "register");
    if (gen !== generation) return;
    set({ run: r });
    const reg = r.servers?.[server.id]?.steps.register;
    if (reg?.status !== "done") throw new Error(reg?.error_description || "The agent couldn't register with the server.");
    await loadSampleServer();
    if (gen !== generation) return;
  }
  await getToken(runId, server.id, gen);
  if (gen !== generation) return;
  if (waitingForApproval()) {
    set({ neededApproval: true });
    refreshAccessRequests(server.id);
    void watchApproval(runId, server.id, gen);
    return;
  }
  const tok = serverRun()?.steps.token;
  if (tok?.status !== "done") throw new Error(explainRunError(tok?.error, tok?.error_description));
  await discover(runId, server.id, gen);
}

/**
 * The token request filed an access request; the app's Connections tab may
 * have loaded its list before that, so make it fetch the list again.
 */
function refreshAccessRequests(serverId: string) {
  dispatchRef?.(baseApi.util.invalidateTags([{ type: "AgentRequest", id: serverId }]));
}

/** While held, checks every few seconds whether an admin approved the agent, then carries on. */
async function watchApproval(runId: string, serverId: string, gen: number) {
  while (gen === generation && waitingForApproval()) {
    await wait(APPROVAL_POLL_MS);
    if (gen !== generation) return;
    try {
      refreshAccessRequests(serverId);
      const server = (await api().servers()).find((s) => s.id === serverId);
      if (gen !== generation) return;
      if (server) set({ server });
      if (server?.approval !== "approved" || state.busy) continue;
      await guarded("Approved: getting a token", async (g) => {
        await getToken(runId, serverId, g);
        if (g !== generation || waitingForApproval()) return;
        const tok = serverRun()?.steps.token;
        if (tok?.status !== "done") throw new Error(explainRunError(tok?.error, tok?.error_description));
        await discover(runId, serverId, g);
      });
    } catch {
      /* try again on the next tick */
    }
  }
}

/**
 * Sam signs in. With `popup` (opened from the click) the person sees AuthSec's
 * login and consent pages; without it AuthSec plays Sam's part itself.
 */
export function signInAsSam(popup: Window | null) {
  return guarded(popup ? "Waiting for Sam to sign in" : "Signing Sam in", async (gen) => {
    const server = state.server ?? (await loadSampleServer());
    if (!server) throw new Error("This workspace's Playground has no sample server.");
    if (!server.ready) throw new Error(`${server.name} is still being set up in Applications.`);
    await prepareServer(server);
    const st = await api().state();
    const person = st.people.find((p) => p.person === PERSON);
    const sam = person ? { name: person.name, email: person.email, password: person.password } : null;
    set({ sam });
    const started = await api().start(!popup);
    if (gen !== generation) return;
    let run = started.run;
    if (!run.steps.sign_in) {
      if (popup && !popup.closed) popup.location.href = started.authorize_url;
      set({ signInUrl: started.authorize_url });
      const stop = answerSignInRequests(
        () => popup,
        () => sam,
      );
      try {
        const until = Date.now() + SIGN_IN_TIMEOUT_MS;
        while (!run.steps.sign_in) {
          if (gen !== generation) return;
          if (Date.now() > until) throw new Error("The sign-in wasn't finished within 5 minutes. Try again.");
          await wait(1500);
          run = await api().getRun(run.id);
        }
      } finally {
        stop();
      }
    }
    if (gen !== generation) return;
    popup?.close();
    set({ run, calls: [], neededApproval: false, signInUrl: null });
    if (run.steps.sign_in?.status !== "done") {
      throw new Error(explainRunError(run.steps.sign_in?.error, run.steps.sign_in?.error_description));
    }
    const fresh = (await loadSampleServer()) ?? server;
    if (gen !== generation) return;
    set({ busy: "Connecting the agent" });
    await connect(run.id, fresh, gen);
  });
}

/** Calls one of the server's tools with the agent's token. */
export function callTool(tool: string, args: Record<string, unknown> = {}) {
  return guarded(`Calling ${tool}`, async (gen) => {
    const run = state.run;
    const server = state.server;
    if (!run || !server) throw new Error("Sign in as Sam first.");
    const res = await api().call(run.id, server.id, tool, args);
    if (gen === generation) set({ calls: [res, ...state.calls].slice(0, 10) });
  });
}

export function setRealTourServer(server: PlaygroundServer) {
  set({ server });
}

/** Forgets the run in the browser (a new sign-in next time). Nothing changes in AuthSec. */
export function resetRealTour() {
  generation++;
  set({ ...initial, server: state.server });
}

/**
 * A clean test app for a new run: the Playground is reset, so a new agent has
 * to be approved again and Sam consents again (a new Sam, new password). Sam's
 * role on the sample server is kept (`keepRole`) or cleared, so the tour's
 * Access step has the person choose it. Other applications aren't touched.
 */
export async function freshTestApp(keepRole: boolean) {
  const d = dispatchRef;
  if (!d) throw new Error("The tour isn't connected to the app yet.");
  const roleId = keepRole ? (state.server?.people[PERSON] ?? "none") : "none";
  resetRealTour();
  set({ busy: "Resetting the test app" });
  try {
    await d(playgroundEndpoints.resetPlayground.initiate()).unwrap();
    const server = await loadSampleServer();
    if (server && (server.people[PERSON] ?? "none") !== roleId) {
      await api().setRole(server.id, roleId);
      await loadSampleServer();
    }
    await loadTourContext();
  } finally {
    set({ busy: null });
  }
}

/** A tool's sample arguments: a new note to create, or the newest note for get/delete. */
export function sampleArgs(tool: string): Record<string, unknown> {
  if (/create/.test(tool)) return { title: "Hello from the agent", body: "Written through AuthSec." };
  if (/get|delete|read|remove/.test(tool)) {
    const created = state.calls.find((c) => /create/.test(c.tool) && c.http_status === 200);
    const text = (created?.response as { result?: { content?: { text?: string }[] } } | undefined)?.result?.content?.[0]?.text;
    try {
      const id = text ? (JSON.parse(text) as { id?: string }).id : undefined;
      if (id) return { id };
    } catch {
      /* no id: let the server say what it needs */
    }
  }
  return {};
}
