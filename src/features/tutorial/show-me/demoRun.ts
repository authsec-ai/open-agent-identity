/**
 * "Show me how it's done": a simulated run of what someone just set up in the
 * console (an AI agent, a service account, a Kubernetes workload or a client
 * app). Everything here is sample data. The last step drops a matching record
 * into Tutorial mode's in-memory workspace so the person can see it on the real
 * Consent grants or M2M logs page; none of it reaches the backend, and Tutorial
 * mode's "Reset demo" (or a reload) clears it.
 */

import type { DemoDb } from "../demo/db";
import { getDemoDb, notifyDemoChange } from "../demo/state";

export type DemoKind = "agent" | "service_account" | "workload" | "client" | "application";

export interface DemoFile {
  name: string;
  /** A CodeBlock language: python, dotenv, json, yaml, text… */
  language: string;
  code: string;
}

export interface ShowMeContext {
  kind: DemoKind;
  /** The agent's, service account's, workload's or client app's name. */
  name: string;
  clientId: string;
  /** The application it was set up for, when one was chosen. */
  appName?: string;
  resourceUri?: string;
  scopes: string[];
  /** The project as the developer has it: the first file is the one typed in. */
  files: DemoFile[];
  /** Kubernetes workloads: the pod's SPIFFE ID. */
  spiffeId?: string;
  /** The AuthSec issuer the server's metadata points agents to. */
  issuer?: string;
}

// ── Durations (the consent page's choices) ────────────────────────────────────

export interface GrantDuration {
  id: string;
  label: string;
  ms: number;
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The lengths AuthSec's consent page offers (besides "Just this once" and Custom). */
export const GRANT_DURATIONS: GrantDuration[] = [
  { id: "1h", label: "1 hour", ms: HOUR },
  { id: "1d", label: "1 day", ms: DAY },
  { id: "7d", label: "7 days", ms: 7 * DAY },
  { id: "30d", label: "30 days", ms: 30 * DAY },
];

export type CustomUnit = "minutes" | "hours" | "days";
const UNIT_MS: Record<CustomUnit, number> = { minutes: MINUTE, hours: HOUR, days: DAY };

/** The same bounds the backend enforces: 5 minutes to 365 days. */
export function customDuration(amount: number, unit: CustomUnit): GrantDuration | null {
  if (!Number.isInteger(amount) || amount <= 0) return null;
  const ms = amount * UNIT_MS[unit];
  if (ms < 5 * MINUTE || ms > 365 * DAY) return null;
  const label = `${amount} ${amount === 1 ? unit.slice(0, -1) : unit}`;
  return { id: "custom", label, ms };
}

// ── Sample people and apps ────────────────────────────────────────────────────

/** The sample end user who signs in during the demos (one of Tutorial mode's end users). */
export const SAMPLE_PERSON = { name: "Aisha Bello", email: "aisha.bello@northwind.example" };

const FALLBACK_APP = "Customer Data API";
const FALLBACK_URI = "https://crm-api.northwind.example/mcp";

export const appName = (ctx: ShowMeContext) => ctx.appName ?? FALLBACK_APP;
export const resourceUri = (ctx: ShowMeContext) => ctx.resourceUri ?? FALLBACK_URI;
export const projectName = (ctx: ShowMeContext) =>
  ctx.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "my-service";
export const scopeList = (ctx: ShowMeContext, fallback = "customers:read customers:write") =>
  ctx.scopes.length ? ctx.scopes.join(" ") : fallback;

function demoApp(db: DemoDb, preferred?: string) {
  return (
    db.applications.find((a) => a.name === preferred) ??
    db.applications.find((a) => a.name === FALLBACK_APP) ??
    db.applications[0]
  );
}

function appScopes(db: DemoDb, appId: string, max = 2): string[] {
  return db.scopes
    .filter((s) => s.application_id === appId)
    .slice(0, max)
    .map((s) => s.scope_string);
}

// ── Project files ─────────────────────────────────────────────────────────────

/** A Python project from a wizard's Code step: main.py is typed in, .env is beside it. */
export function pythonProject(code: string, env: string): DemoFile[] {
  return [
    { name: "main.py", language: "python", code },
    { name: ".env", language: "dotenv", code: env },
    { name: "requirements.txt", language: "text", code: "authsec-sdk>=4.7.3\nmcp>=2.3,<3\npython-dotenv>=1.0" },
  ];
}

/** VS Code's MCP config pointing at the application: what a client app's user adds. */
export function clientProject(serverName: string, uri: string): DemoFile[] {
  const config = { servers: { [serverName]: { type: "http", url: uri } } };
  return [{ name: ".vscode/mcp.json", language: "json", code: JSON.stringify(config, null, 2) }];
}

/** The demo context for a client app (VS Code, Claude Desktop…) connecting to an application. */
export function clientDemoContext(name: string, clientId: string, appName?: string, uri?: string): ShowMeContext {
  const serverName = (appName ?? FALLBACK_APP).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return {
    kind: "client",
    name,
    clientId,
    appName,
    resourceUri: uri,
    scopes: [],
    files: clientProject(serverName, uri ?? FALLBACK_URI),
  };
}

/** The pod spec and the code inside it, for a Kubernetes (SPIFFE) workload. */
export function workloadProject(name: string, spiffeId: string, code: string): DemoFile[] {
  const deployment = `apiVersion: apps/v1
kind: Deployment
metadata:
  name: ${name}
spec:
  template:
    metadata:
      labels:
        app: ${name}
    spec:
      serviceAccountName: ${name}
      containers:
        - name: ${name}
          image: registry.northwind.example/${name}:1.0
          env:
            - name: SPIFFE_ENDPOINT_SOCKET
              value: unix:///run/spire/agent-sockets/api.sock
          volumeMounts:
            - name: spire-agent-socket
              mountPath: /run/spire/agent-sockets
              readOnly: true
      volumes:
        - name: spire-agent-socket
          hostPath:
            path: /run/spire/agent-sockets
# SPIRE issues this pod a JWT-SVID for:
#   ${spiffeId}`;
  return [
    { name: "k8s/deployment.yaml", language: "yaml", code: deployment },
    { name: "main.py", language: "python", code },
  ];
}

// ── Terminal scripts ──────────────────────────────────────────────────────────

export type Tone = "cmd" | "info" | "ok" | "wait" | "dim" | "warn";

export interface TermLine {
  text: string;
  tone: Tone;
}

export function agentRunLines(ctx: ShowMeContext): TermLine[] {
  return [
    { text: `${projectName(ctx)} $ python main.py`, tone: "cmd" },
    { text: `Loading AUTHSEC_* settings from .env (client ${ctx.clientId})`, tone: "dim" },
    { text: "No one is signed in. Opening the browser so a person can sign in…", tone: "info" },
    { text: `✓ ${SAMPLE_PERSON.name} signed in (${SAMPLE_PERSON.email})`, tone: "ok" },
    { text: `Exchanging that sign-in for a token on ${appName(ctx)} (ID-JAG)…`, tone: "info" },
    { text: `First call from ${ctx.name}: waiting for an admin to approve it on ${appName(ctx)}…`, tone: "wait" },
    { text: "✓ Approved by an admin. Polling stopped.", tone: "ok" },
    { text: `${SAMPLE_PERSON.name} hasn't consented to ${ctx.name} yet. Showing the consent screen…`, tone: "info" },
  ];
}

export function serviceRunLines(ctx: ShowMeContext): TermLine[] {
  const scopes = scopeList(ctx, "customers:read");
  return [
    { text: `${projectName(ctx)} $ python main.py`, tone: "cmd" },
    { text: `Loading AUTHSEC_* settings from .env (client ${ctx.clientId})`, tone: "dim" },
    { text: "POST /oauth/token  grant_type=client_credentials", tone: "info" },
    { text: `✓ Access token received · scope: ${scopes} · expires in 15 min`, tone: "ok" },
    { text: `POST ${resourceUri(ctx)}  Authorization: Bearer eyJhbGciOi…`, tone: "info" },
    { text: `✓ initialize → connected to ${appName(ctx)}`, tone: "ok" },
    { text: `✓ tools/list → only the tools ${scopes} allows`, tone: "ok" },
    { text: "Done. Every call above was checked by AuthSec and written to the M2M log.", tone: "dim" },
  ];
}

export function workloadRunLines(ctx: ShowMeContext): TermLine[] {
  const scopes = scopeList(ctx, "customers:read");
  const spiffe = ctx.spiffeId ?? `spiffe://northwind.example/ns/default/sa/${projectName(ctx)}`;
  return [
    { text: `${projectName(ctx)} $ kubectl apply -f k8s/deployment.yaml`, tone: "cmd" },
    { text: `deployment.apps/${projectName(ctx)} created`, tone: "dim" },
    { text: "Waiting for the SPIRE agent to attest the pod…", tone: "wait" },
    { text: `✓ Pod attested. JWT-SVID issued for ${spiffe} (expires in 5 min)`, tone: "ok" },
    { text: "POST /oauth/token  grant_type=jwt-bearer  assertion=<JWT-SVID>", tone: "info" },
    { text: `✓ Access token received · scope: ${scopes} · no client secret anywhere`, tone: "ok" },
    { text: `POST ${resourceUri(ctx)}  Authorization: Bearer eyJhbGciOi…`, tone: "info" },
    { text: `✓ tools/list → only the tools ${scopes} allows`, tone: "ok" },
    { text: "SPIRE rotates the SVID before it expires; the pod never stores a credential.", tone: "dim" },
  ];
}

export function clientConnectLines(ctx: ShowMeContext): TermLine[] {
  const uri = resourceUri(ctx);
  return [
    { text: `[info] Starting server ${projectName({ ...ctx, name: appName(ctx) })}`, tone: "dim" },
    { text: `[info] Connecting to ${uri}`, tone: "info" },
    { text: `[warn] 401 Unauthorized · WWW-Authenticate: Bearer resource_metadata="…/.well-known/oauth-protected-resource"`, tone: "warn" },
    { text: "[info] Found the authorization server: AuthSec", tone: "info" },
    { text: `[info] Registered as an OAuth client (${ctx.clientId})`, tone: "info" },
    { text: "[info] Opening the browser for sign-in…", tone: "wait" },
    { text: `[info] ✓ ${SAMPLE_PERSON.name} signed in. Waiting for consent…`, tone: "ok" },
  ];
}

// ── Protecting an MCP server (Create application) ─────────────────────────────
// Every step and output below follows docs.authsec.dev/sdk/python/protect-mcp-server.

/** The two example tools in the docs' server.py, and the scope each is mapped to. */
export function serverTools(ctx: ShowMeContext): Array<{ name: string; description: string; scope: string }> {
  const read = ctx.scopes.find((s) => s.endsWith(":tools:read")) ?? ctx.scopes[0] ?? "my_mcp:tools:read";
  const write = ctx.scopes.find((s) => s.endsWith(":tools:write")) ?? ctx.scopes[1] ?? read;
  return [
    { name: "add_no", description: "Add two numbers", scope: read },
    { name: "multiply_no", description: "Multiply two numbers", scope: write },
  ];
}

/** The base URL and path of the resource URI. */
function splitResource(ctx: ShowMeContext): { base: string; path: string } {
  try {
    const u = new URL(resourceUri(ctx));
    return { base: u.origin, path: u.pathname.replace(/\/$/, "") || "/mcp" };
  } catch {
    return { base: "https://mcp.example.com", path: "/mcp" };
  }
}

/** Docs › Prerequisites. */
export function serverInstallLines(): TermLine[] {
  return [
    { text: "pip install authsec-sdk fastapi uvicorn python-dotenv mcp", tone: "cmd" },
    { text: "Collecting authsec-sdk", tone: "dim" },
    { text: "Collecting fastapi", tone: "dim" },
    { text: "Collecting uvicorn", tone: "dim" },
    { text: "Successfully installed authsec-sdk fastapi mcp python-dotenv uvicorn", tone: "ok" },
  ];
}

/**
 * Docs › The complete server (run command) and "Two things happen automatically
 * at startup". Uvicorn's lines are its own; the SDK's work is shown as comments,
 * not as log lines it may not print word for word.
 */
export function serverRunLines(ctx: ShowMeContext): TermLine[] {
  const { path } = splitResource(ctx);
  const tools = serverTools(ctx).map((t) => t.name).join(", ");
  return [
    { text: "uvicorn server:app --host 0.0.0.0 --port 8000", tone: "cmd" },
    { text: "INFO:     Started server process [4821]", tone: "dim" },
    { text: "INFO:     Waiting for application startup.", tone: "dim" },
    { text: `# from_env() read the AUTHSEC_* settings for ${appName(ctx)}`, tone: "info" },
    { text: `# PRM published at /.well-known/oauth-protected-resource${path} (RFC 9728)`, tone: "info" },
    { text: `# Manifest published to AuthSec: ${tools}`, tone: "info" },
    { text: "INFO:     Application startup complete.", tone: "dim" },
    { text: "INFO:     Uvicorn running on http://0.0.0.0:8000 (Press CTRL+C to quit)", tone: "ok" },
  ];
}

/** Docs › Verify the protection: the two curl checks and what they return. */
export function serverVerifyLines(ctx: ShowMeContext, issuer: string): TermLine[] {
  const { base, path } = splitResource(ctx);
  const prm = `${base}/.well-known/oauth-protected-resource${path}`;
  return [
    { text: "# 1. PRM metadata is served (agents discover your server through this)", tone: "dim" },
    { text: `curl ${prm}`, tone: "cmd" },
    {
      text: JSON.stringify({ resource: resourceUri(ctx), authorization_servers: [issuer], scopes_supported: ctx.scopes.slice(0, 4) }, null, 2),
      tone: "ok",
    },
    { text: "# 2. Unauthenticated calls get a 401 + WWW-Authenticate challenge", tone: "dim" },
    { text: `curl -i -X POST ${resourceUri(ctx)} -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","method":"tools/list","id":1}'`, tone: "cmd" },
    { text: "HTTP/1.1 401 Unauthorized", tone: "warn" },
    { text: `WWW-Authenticate: Bearer resource_metadata="${prm}"`, tone: "warn" },
  ];
}

/** Adds the application being created, as it looks once its server has run and its tools are mapped. */
export function addSampleApplication(ctx: ShowMeContext): string {
  const db = getDemoDb();
  const now = new Date().toISOString();
  const id = `app-show-me-${Date.now()}`;
  const { base, path } = splitResource(ctx);
  const scopeRows = ctx.scopes.map((key, i) => ({
    id: `${id}-scope-${i}`,
    application_id: id,
    scope_string: key,
    display_name: key,
    description: "Created from the access vocabulary you picked",
    risk_level: key.endsWith(":admin") ? ("high" as const) : key.includes("write") ? ("medium" as const) : ("low" as const),
    created_at: now,
  }));
  const scopeId = (key: string) => scopeRows.find((s) => s.scope_string === key)?.id;
  db.scopes.push(...scopeRows);
  for (const t of serverTools(ctx)) {
    const sid = scopeId(t.scope);
    db.tools.push({
      id: `${id}-tool-${t.name}`,
      application_id: id,
      name: t.name,
      title: t.description,
      description: t.description,
      scope_ids: sid ? [sid] : [],
      suggested: [t.scope],
      is_public: false,
      inventory_source: "sdk_manifest",
      created_at: now,
    });
  }
  // Create application also makes an empty default "viewer" role.
  db.roles.push({
    id: `${id}-role-viewer`,
    application_id: id,
    name: "viewer",
    label: "Viewer",
    description: "Default role, empty until you bind scopes to it",
    is_default: true,
    scope_ids: [],
    source: "preset",
    updated_at: now,
  });
  db.applications.unshift({
    id,
    workspace_id: db.workspaceId,
    name: appName(ctx),
    public_base_url: base,
    protected_base_path: path,
    resource_uri: resourceUri(ctx),
    scopes_supported: ctx.scopes,
    registration_modes: ["dcr", "cimd", "prereg"],
    active: true,
    access_policy_enabled: false,
    access_policy_role_name: "viewer",
    last_scan_status: "succeeded",
    scan_generation: 1,
    last_successful_generation: 1,
    last_scan_started_at: now,
    last_scan_completed_at: now,
    last_validated_at: now,
    last_validation_status: "passed",
    state: "ready",
    created_at: now,
    updated_at: now,
  });
  notifyDemoChange();
  return `/applications/${id}/tools`;
}

// ── Records the last step adds to Tutorial mode ───────────────────────────────

/** Adds the consent the demo's person just gave, and returns the page that lists it. */
export function addSampleConsent(ctx: ShowMeContext, duration: GrantDuration): string {
  const db = getDemoDb();
  const app = demoApp(db, ctx.appName);
  const user = db.endUsers.find((u) => u.email === SAMPLE_PERSON.email) ?? db.endUsers[0];
  const now = Date.now();
  db.consents.unshift({
    id: `cg-show-me-${now}`,
    user_id: user?.id ?? "demo-user",
    client_id: ctx.clientId,
    client_name: ctx.name,
    resource_server_id: app.id,
    resource_name: app.name,
    granted_scopes: appScopes(db, app.id),
    expires_at: new Date(now + duration.ms).toISOString(),
    time_limited: true,
    created_at: new Date(now).toISOString(),
  });
  notifyDemoChange();
  return `/applications/${app.id}/consent-grants`;
}

/** Adds the machine's token request from the demo run, and returns the M2M logs page. */
export function addSampleM2MLog(ctx: ShowMeContext): string {
  const db = getDemoDb();
  const app = demoApp(db, ctx.appName);
  const scopes = (ctx.scopes.length ? ctx.scopes : appScopes(db, app.id)).join(" ");
  const now = Date.now();
  db.m2mLogs.unshift({
    id: `m2m-show-me-${now}`,
    createdAt: new Date(now).toISOString(),
    workspaceId: db.workspaceId,
    tokenFamily: `tf-show-me-${now}`,
    clientId: ctx.clientId,
    subjectType: ctx.kind === "workload" ? "workload" : "service_account",
    subjectId: ctx.kind === "workload" ? ctx.spiffeId ?? ctx.name : ctx.name,
    resourceServerId: app.id,
    pdpEffect: "permit",
    gateEffect: "permit",
    pdpAgrees: true,
    scopesRequested: scopes,
    scopesGranted: scopes,
    pdpReason: "Sample run from Show me how it's done",
  });
  notifyDemoChange();
  return "/logs/m2m";
}
