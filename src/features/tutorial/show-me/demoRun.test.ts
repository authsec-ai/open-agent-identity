import { beforeEach, describe, expect, it } from "vitest";

import { resetDemoDb } from "../demo/state";
import {
  addSampleApplication,
  addSampleConsent,
  addSampleM2MLog,
  agentRunLines,
  clientDemoContext,
  customDuration,
  GRANT_DURATIONS,
  pythonProject,
  SAMPLE_PERSON,
  serverInstallLines,
  serverRunLines,
  serverTools,
  serverVerifyLines,
  serviceRunLines,
  workloadProject,
  workloadRunLines,
  type ShowMeContext,
} from "./demoRun";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const agent: ShowMeContext = {
  kind: "agent",
  name: "Support Copilot",
  clientId: "nw-support-copilot-1",
  appName: "Customer Data API",
  scopes: ["customers:read"],
  files: pythonProject("print('hi')", "AUTHSEC_ISSUER=x"),
};

describe("customDuration", () => {
  it("matches the backend's bounds: 5 minutes to 365 days", () => {
    expect(customDuration(5, "minutes")?.ms).toBe(5 * MINUTE);
    expect(customDuration(365, "days")?.ms).toBe(365 * DAY);
    expect(customDuration(4, "minutes")).toBeNull();
    expect(customDuration(366, "days")).toBeNull();
  });

  it("only takes whole numbers above zero", () => {
    expect(customDuration(0, "hours")).toBeNull();
    expect(customDuration(-2, "hours")).toBeNull();
    expect(customDuration(1.5, "hours")).toBeNull();
    expect(customDuration(Number.NaN, "hours")).toBeNull();
  });

  it("labels the length in plain words", () => {
    expect(customDuration(1, "hours")?.label).toBe("1 hour");
    expect(customDuration(90, "minutes")?.label).toBe("90 minutes");
  });

  it("offers the same presets as the consent page", () => {
    expect(GRANT_DURATIONS.map((d) => d.id)).toEqual(["1h", "1d", "7d", "30d"]);
  });
});

describe("project files", () => {
  it("types main.py first and keeps the .env beside it", () => {
    const files = pythonProject("code", "env");
    expect(files[0]).toMatchObject({ name: "main.py", language: "python", code: "code" });
    expect(files.find((f) => f.name === ".env")?.code).toBe("env");
  });

  it("points a client app's MCP config at the application", () => {
    const ctx = clientDemoContext("VS Code", "nw-vscode", "GitHub MCP Server", "https://mcp.example.com/mcp");
    const config = JSON.parse(ctx.files[0].code);
    expect(ctx.kind).toBe("client");
    expect(config.servers["github-mcp-server"]).toEqual({ type: "http", url: "https://mcp.example.com/mcp" });
  });

  it("mounts the SPIRE socket in a workload's deployment", () => {
    const [deployment] = workloadProject("billing", "spiffe://nw/ns/default/sa/billing", "code");
    expect(deployment.language).toBe("yaml");
    expect(deployment.code).toContain("SPIFFE_ENDPOINT_SOCKET");
    expect(deployment.code).toContain("spiffe://nw/ns/default/sa/billing");
  });
});

describe("terminal scripts", () => {
  it("tell the agent story in the order the backend runs it", () => {
    const text = agentRunLines(agent).map((l) => l.text);
    const signIn = text.findIndex((t) => t.includes("signed in"));
    const approval = text.findIndex((t) => t.includes("waiting for an admin"));
    const consent = text.findIndex((t) => t.includes("consent screen"));
    expect(signIn).toBeGreaterThan(-1);
    expect(approval).toBeGreaterThan(signIn);
    expect(consent).toBeGreaterThan(approval);
  });

  it("use the service account's own client ID and scopes", () => {
    const sa: ShowMeContext = { ...agent, kind: "service_account", scopes: ["repo:read"] };
    const text = serviceRunLines(sa).map((l) => l.text).join("\n");
    expect(text).toContain("nw-support-copilot-1");
    expect(text).toContain("repo:read");
  });

  it("never mention a client secret for a workload", () => {
    const wl: ShowMeContext = { ...agent, kind: "workload", spiffeId: "spiffe://nw/ns/a/sa/b" };
    const text = workloadRunLines(wl).map((l) => l.text).join("\n");
    expect(text).toContain("spiffe://nw/ns/a/sa/b");
    expect(text).toContain("no client secret");
  });
});

describe("records added to Tutorial mode", () => {
  beforeEach(() => {
    resetDemoDb();
  });

  it("adds a time-limited consent that ends after the chosen length", () => {
    const db = resetDemoDb();
    const before = db.consents.length;
    const started = Date.now();
    const route = addSampleConsent(agent, GRANT_DURATIONS[0]);
    const grant = db.consents[0];

    expect(db.consents).toHaveLength(before + 1);
    expect(grant.client_name).toBe("Support Copilot");
    expect(grant.time_limited).toBe(true);
    const ms = new Date(grant.expires_at).getTime() - started;
    expect(ms).toBeGreaterThanOrEqual(60 * MINUTE - 1000);
    expect(ms).toBeLessThanOrEqual(60 * MINUTE + 1000);
    expect(route).toBe(`/applications/${grant.resource_server_id}/consent-grants`);
    expect(db.endUsers.some((u) => u.id === grant.user_id && u.email === SAMPLE_PERSON.email)).toBe(true);
  });

  it("records a service account's call as a permitted M2M log", () => {
    const db = resetDemoDb();
    const route = addSampleM2MLog({ ...agent, kind: "service_account" });
    expect(route).toBe("/logs/m2m");
    expect(db.m2mLogs[0]).toMatchObject({ clientId: "nw-support-copilot-1", subjectType: "service_account", pdpEffect: "permit" });
  });

  it("records a workload's call under its SPIFFE ID", () => {
    const db = resetDemoDb();
    addSampleM2MLog({ ...agent, kind: "workload", spiffeId: "spiffe://nw/ns/a/sa/b" });
    expect(db.m2mLogs[0]).toMatchObject({ subjectType: "workload", subjectId: "spiffe://nw/ns/a/sa/b" });
  });
});

describe("protecting an MCP server (Create application)", () => {
  const app: ShowMeContext = {
    kind: "application",
    name: "GitHub MCP Server",
    clientId: "",
    appName: "GitHub MCP Server",
    resourceUri: "https://mcp.acme.dev/mcp",
    scopes: ["github_mcp_server:read", "github_mcp_server:write", "github_mcp_server:tools:read", "github_mcp_server:tools:write"],
    files: [
      { name: "server.py", language: "python", code: "mount_mcp(app, \"/mcp\", mcp, cfg)" },
      { name: ".env", language: "dotenv", code: "AUTHSEC_RESOURCE_URI=https://mcp.acme.dev/mcp" },
    ],
  };

  it("maps the docs' two tools to the tools:read and tools:write scopes", () => {
    expect(serverTools(app)).toEqual([
      { name: "add_no", description: "Add two numbers", scope: "github_mcp_server:tools:read" },
      { name: "multiply_no", description: "Multiply two numbers", scope: "github_mcp_server:tools:write" },
    ]);
  });

  it("verifies with the docs' two checks: the PRM document, then a 401 pointing at it", () => {
    const text = serverVerifyLines(app, "https://app.authsec.ai").map((l) => l.text).join("\n");
    expect(text).toContain("curl https://mcp.acme.dev/.well-known/oauth-protected-resource/mcp");
    expect(text).toContain('"authorization_servers": [\n    "https://app.authsec.ai"\n  ]');
    expect(text).toContain("HTTP/1.1 401 Unauthorized");
    expect(text).toContain('WWW-Authenticate: Bearer resource_metadata="https://mcp.acme.dev/.well-known/oauth-protected-resource/mcp"');
  });

  it("runs the server with the docs' uvicorn command and installs the docs' packages", () => {
    expect(serverRunLines(app)[0].text).toBe("uvicorn server:app --host 0.0.0.0 --port 8000");
    expect(serverInstallLines()[0].text).toBe("pip install authsec-sdk fastapi uvicorn python-dotenv mcp");
  });

  it("adds the application as the console has it after the first run: scopes, mapped manifest tools and an empty viewer role", () => {
    const db = resetDemoDb();
    const route = addSampleApplication(app);
    const created = db.applications[0];
    expect(created.name).toBe("GitHub MCP Server");
    expect(created.resource_uri).toBe("https://mcp.acme.dev/mcp");
    expect(route).toBe(`/applications/${created.id}/tools`);

    const tools = db.tools.filter((t) => t.application_id === created.id);
    expect(tools.map((t) => t.name)).toEqual(["add_no", "multiply_no"]);
    expect(tools.every((t) => t.inventory_source === "sdk_manifest" && t.scope_ids.length === 1)).toBe(true);

    const viewer = db.roles.find((r) => r.application_id === created.id);
    expect(viewer).toMatchObject({ name: "viewer", is_default: true, scope_ids: [] });
    expect(db.scopes.filter((s) => s.application_id === created.id)).toHaveLength(4);
  });
});
