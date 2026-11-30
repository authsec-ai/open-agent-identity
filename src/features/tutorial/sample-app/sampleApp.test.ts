import { describe, expect, it } from "vitest";
import { createSeed, type DemoDb } from "../demo/db";
import { hasSampleApp, provisionSampleApp, removeSampleApp } from "./provision";
import { SAMPLE_APP_ID, SAMPLE_USER_ID } from "./sampleData";
import { callSampleTool } from "./sampleMcpServer";
import { isSampleRunComplete, sampleRun } from "./sampleRun";

const seed = () => createSeed({ workspaceId: "ws-test", actorEmail: "admin@test.example", now: Date.now() });

const counts = (db: DemoDb) => ({
  applications: db.applications.length,
  scopes: db.scopes.length,
  roles: db.roles.length,
  tools: db.tools.length,
  assignments: db.assignments.length,
  clients: db.clients.length,
  consents: db.consents.length,
  endUsers: db.endUsers.length,
});

describe("sample app provisioning", () => {
  it("adds a complete app and is idempotent", () => {
    const db = seed();
    provisionSampleApp(db);
    const once = counts(db);
    provisionSampleApp(db);
    expect(counts(db)).toEqual(once);
    expect(hasSampleApp(db)).toBe(true);
    const app = db.applications.find((a) => a.id === SAMPLE_APP_ID)!;
    expect(app.tools_count).toBe(4);
    expect(app.scopes_count).toBe(3);
    expect(app.roles_count).toBe(3);
    expect(app.client_count).toBe(1);
  });

  it("removal leaves the seed workspace exactly as it was", () => {
    const db = seed();
    const before = counts(db);
    provisionSampleApp(db);
    sampleRun.runAll(db);
    removeSampleApp(db);
    expect(counts(db)).toEqual(before);
    expect(db.sampleRun).toBeUndefined();
  });
});

describe("sample run", () => {
  it("enforces the order of the steps", () => {
    const db = seed();
    provisionSampleApp(db);
    expect(() => sampleRun.idJag(db)).toThrow();
  });

  it("goes from sign-in to revoke", () => {
    const db = seed();
    provisionSampleApp(db);
    sampleRun.runAll(db);
    const state = db.sampleRun!;
    expect(isSampleRunComplete(db)).toBe(true);
    expect(db.consents.some((c) => c.user_id === SAMPLE_USER_ID && c.resource_server_id === SAMPLE_APP_ID)).toBe(true);
    expect(state.idJag?.header.typ).toBe("oauth-id-jag+jwt");
    const statusOf = (label: RegExp) => state.calls.find((c) => label.test(c.label))?.status;
    expect(statusOf(/create_note/)).toBe(200);
    expect(statusOf(/delete_note/)).toBe(403);
    expect(statusOf(/after revoke/)).toBe(401);
  });
});

describe("sample MCP server", () => {
  it("returns 401 without a token", () => {
    const db = seed();
    provisionSampleApp(db);
    expect(callSampleTool(db, undefined, "list_notes").status).toBe(401);
  });
});
