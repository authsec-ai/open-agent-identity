import { recordAudit, refreshCounts, type DemoDb } from "../demo/db";
import {
  SAMPLE_AGENT,
  SAMPLE_APP,
  SAMPLE_APP_ID,
  SAMPLE_ASSIGNMENT_ID,
  SAMPLE_CLIENT_ROW_ID,
  SAMPLE_RESOURCE,
  SAMPLE_ROLES,
  SAMPLE_SCOPES,
  SAMPLE_TOOLS,
  SAMPLE_USER,
  SAMPLE_USER_ID,
  type SampleRunState,
} from "./sampleData";

export function hasSampleApp(db: DemoDb): boolean {
  return db.applications.some((a) => a.id === SAMPLE_APP_ID);
}

/** Removes every row the test app owns. Nothing outside the sample id range is touched. */
export function removeSampleApp(db: DemoDb): void {
  const isApp = (id: string | undefined) => id === SAMPLE_APP_ID;
  db.applications = db.applications.filter((a) => !isApp(a.id));
  db.scopes = db.scopes.filter((s) => !isApp(s.application_id));
  db.roles = db.roles.filter((r) => !isApp(r.application_id));
  db.tools = db.tools.filter((t) => !isApp(t.application_id));
  db.assignments = db.assignments.filter((a) => !isApp(a.application_id) && a.identity_id !== SAMPLE_USER_ID);
  db.clients = db.clients.filter((c) => !isApp(c.resource_server_id) && c.id !== SAMPLE_CLIENT_ROW_ID);
  db.consents = db.consents.filter((c) => !isApp(c.resource_server_id) && c.user_id !== SAMPLE_USER_ID);
  db.endUsers = db.endUsers.filter((u) => u.id !== SAMPLE_USER_ID);
  db.requests = db.requests.filter((r) => !isApp(r.application_id));
  db.drift = db.drift.filter((d) => !isApp(d.rs_id));
  db.m2mLogs = db.m2mLogs.filter((l) => !isApp(l.resourceServerId));
  delete db.sampleRun;
}

export function initialSampleRun(nowIso: string): SampleRunState {
  return {
    completed: [],
    calls: [],
    notes: [
      { id: "note-1", title: "Welcome", body: "This note lives inside the sample MCP server.", created_by: SAMPLE_USER.email, created_at: nowIso },
      { id: "note-2", title: "Launch checklist", body: "Tools mapped, roles set, agent approved.", created_by: SAMPLE_USER.email, created_at: nowIso },
    ],
  };
}

/** Starts the sample run over (tokens, grant, calls) without rebuilding the app. */
export function resetSampleRun(db: DemoDb): void {
  db.consents = db.consents.filter((c) => c.user_id !== SAMPLE_USER_ID);
  db.m2mLogs = db.m2mLogs.filter((l) => l.resourceServerId !== SAMPLE_APP_ID);
  db.sampleRun = initialSampleRun(new Date().toISOString());
}

/**
 * Builds the test app from scratch: the app itself, its scopes, tools, roles,
 * a sample user holding the editor role and an approved agent. Re-running it
 * resets everything to this starting point.
 */
export function provisionSampleApp(db: DemoDb): void {
  removeSampleApp(db);
  const now = new Date().toISOString();
  const scopeId = (key: string) => SAMPLE_SCOPES.find((s) => s.key === key)!.id;

  for (const s of SAMPLE_SCOPES) {
    db.scopes.push({ id: s.id, application_id: SAMPLE_APP_ID, scope_string: s.key, display_name: s.label, description: s.description, risk_level: s.risk, created_at: now });
  }
  for (const t of SAMPLE_TOOLS) {
    db.tools.push({
      id: t.id,
      application_id: SAMPLE_APP_ID,
      name: t.name,
      title: t.title,
      description: t.description,
      scope_ids: t.scopes.map(scopeId),
      suggested: [],
      is_public: false,
      inventory_source: "sdk_manifest",
      created_at: now,
    });
  }
  for (const r of SAMPLE_ROLES) {
    db.roles.push({
      id: r.id,
      application_id: SAMPLE_APP_ID,
      name: r.name,
      label: r.label,
      description: r.description,
      is_default: r.isDefault,
      scope_ids: r.scopes.map(scopeId),
      source: "custom",
      updated_at: now,
    });
  }

  const defaultRole = SAMPLE_ROLES.find((r) => r.isDefault)!;
  db.applications.unshift({
    id: SAMPLE_APP_ID,
    workspace_id: db.workspaceId,
    name: SAMPLE_APP.name,
    public_base_url: SAMPLE_APP.url,
    protected_base_path: SAMPLE_APP.path,
    resource_uri: SAMPLE_RESOURCE,
    scopes_supported: SAMPLE_SCOPES.map((s) => s.key),
    registration_modes: ["dcr", "prereg"],
    active: true,
    access_policy_enabled: true,
    access_policy_role_name: defaultRole.name,
    default_role_name: defaultRole.name,
    last_scan_status: "succeeded",
    scan_generation: 1,
    last_successful_generation: 1,
    last_scan_started_at: now,
    last_scan_completed_at: now,
    last_validated_at: now,
    last_validation_status: "passed",
    state: "ready",
    setup_completed_at: now,
    created_at: now,
    updated_at: now,
  });

  db.endUsers.unshift({
    id: SAMPLE_USER_ID,
    email: SAMPLE_USER.email,
    name: SAMPLE_USER.name,
    username: SAMPLE_USER.username,
    active: true,
    status: "active",
    provider: "password",
    mfa_enabled: true,
    mfa_method: ["totp"],
    plan_tier: "free",
    created_at: now,
    first_consent_at: now,
    last_login: null,
  });
  db.assignments.push({
    id: SAMPLE_ASSIGNMENT_ID,
    application_id: SAMPLE_APP_ID,
    identity_type: "user",
    identity_id: SAMPLE_USER_ID,
    role_id: SAMPLE_ROLES.find((r) => r.name === SAMPLE_USER.role)!.id,
    status: "active",
    source: "manual",
    created_at: now,
  });

  db.clients.unshift({
    id: SAMPLE_CLIENT_ROW_ID,
    client_id: SAMPLE_AGENT.clientId,
    client_name: SAMPLE_AGENT.name,
    client_kind: "agent",
    registration_type: "prereg",
    software_id: SAMPLE_AGENT.software,
    software_version: SAMPLE_AGENT.version,
    status: "approved",
    sync_status: "active",
    resource_server_id: SAMPLE_APP_ID,
    resource_server_name: SAMPLE_APP.name,
    redirect_uris: ["http://127.0.0.1:33418/callback"],
    tags: ["agent", "sample"],
    adopted_elsewhere: false,
    created_at: now,
  });

  db.sampleRun = initialSampleRun(now);
  refreshCounts(db);
  recordAudit(db, { action: "sample_app.provision", resource: "application", resourceId: SAMPLE_APP_ID, method: "POST", path: "/authsec/applications (sample)" });
}

// The tutorial store rebuilds the demo data whenever Tutorial mode turns on, so
// a provision asked for while it was off is applied right after that rebuild.
let pendingProvision = false;

export function requestSampleProvision(): void {
  pendingProvision = true;
}

export function takeSampleProvisionRequest(): boolean {
  const pending = pendingProvision;
  pendingProvision = false;
  return pending;
}
