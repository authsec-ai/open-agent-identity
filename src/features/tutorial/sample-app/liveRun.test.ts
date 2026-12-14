import { describe, expect, it, vi } from "vitest";
import type { PlaygroundRun, PlaygroundState, PlaygroundToolCall } from "@/app/api/playgroundApi";
import { createSeed } from "../demo/db";
import { cancelLiveRun, runLiveAll, type PlaygroundPort } from "./liveRun";
import { provisionSampleApp } from "./provision";
import { SAMPLE_CONSENT_ID } from "./sampleData";
import { isSampleRunComplete, sampleRun } from "./sampleRun";

const seed = () => {
  const db = createSeed({ workspaceId: "ws-test", actorEmail: "admin@test.example", now: Date.now() });
  provisionSampleApp(db);
  return db;
};

const at = new Date().toISOString();

function fakePort(over: Partial<PlaygroundPort> = {}, state: Partial<PlaygroundState> = {}) {
  const run: PlaygroundRun = { id: "run-1", person: "sam", steps: {}, has_token: false, expires_at: at, created_at: at };
  const call = (tool: string, http_status: number, response: unknown): PlaygroundToolCall => ({
    tool,
    request: { method: "tools/call", params: { name: tool } },
    http_status,
    response,
    called_at: at,
    token_sent: true,
  });
  const port: PlaygroundPort = {
    state: async () =>
      ({
        id_jag_ready: true,
        agent: { client_id: "agent", name: "Notes Agent", allowed: false },
        people: [{ person: "sam", name: "Sam", email: "sam@x", password: "pw", role: "viewer" }],
        ...state,
      }) as PlaygroundState,
    setRole: vi.fn(async () => {}),
    allowAgent: vi.fn(async () => {}),
    start: async () => {
      run.steps.sign_in = {
        status: "done",
        at,
        claims: { sub: "sam", email: "sam@x" },
        consent: { choice: "now", scopes: ["notes:read", "notes:write"] },
      };
      return { run: { ...run }, authorize_url: "https://authsec.example/authorize" };
    },
    getRun: async () => ({ ...run }),
    step: async (_id, s) => {
      if (s === "id-jag") run.steps.id_jag = { status: "done", at, header: { typ: "oauth-id-jag+jwt" }, claims: { aud: "notes" } };
      if (s === "token") run.steps.token = { status: "done", at, scope: "notes:read notes:write", claims: { sub: "sam" } };
      if (s === "revoke") run.steps.revoke = { status: "done", at };
      return { ...run, steps: { ...run.steps } };
    },
    call: async (_id, tool) => {
      if (tool === "create_note") return call(tool, 200, { result: { content: [{ text: JSON.stringify({ id: "n9" }) }] } });
      if (tool === "delete_note") return call(tool, 403, { error: "insufficient_scope" });
      return call(tool, 401, { error: "invalid_token" });
    },
    wait: async () => {},
    ...over,
  };
  return port;
}

describe("live sample run", () => {
  it("runs every step against the Playground and copies the results into the sandbox", async () => {
    cancelLiveRun();
    const db = seed();
    const port = fakePort();
    const ok = await runLiveAll({ db, port, changed: () => {} });

    expect(ok).toBe(true);
    expect(isSampleRunComplete(db)).toBe(true);
    expect(db.sampleRun?.mode).toBe("live");
    // The tour's story: Sam as an editor with the agent allowed.
    expect(port.setRole).toHaveBeenCalledWith("editor");
    expect(port.allowAgent).toHaveBeenCalled();
    // The grant shows what Sam really allowed.
    expect(db.consents.find((c) => c.id === SAMPLE_CONSENT_ID)?.granted_scopes).toEqual(["notes:read", "notes:write"]);
    const statusOf = (label: RegExp) => db.sampleRun!.calls.find((c) => label.test(c.label))?.status;
    expect(statusOf(/create_note/)).toBe(200);
    expect(statusOf(/delete_note/)).toBe(403);
    expect(statusOf(/after revoke/)).toBe(401);
  });

  it("stops with AuthSec's reason when a step is refused", async () => {
    cancelLiveRun();
    const db = seed();
    const port = fakePort({
      step: async () => ({
        id: "run-1",
        person: "sam",
        has_token: false,
        expires_at: at,
        created_at: at,
        steps: { id_jag: { status: "failed", at, error: "access_denied", error_description: "The company rule refused this agent." } },
      }),
    });
    const ok = await runLiveAll({ db, port, changed: () => {} });
    expect(ok).toBe(false);
    expect(db.sampleRun?.completed).toEqual(["authenticate", "consent"]);
  });

  it("refuses when ID-JAG is off on the server", async () => {
    cancelLiveRun();
    const db = seed();
    const ok = await runLiveAll({ db, port: fakePort({}, { id_jag_ready: false }), changed: () => {} });
    expect(ok).toBe(false);
    expect(db.sampleRun?.completed).toEqual([]);
  });

  it("doesn't mix with a simulated run", async () => {
    cancelLiveRun();
    const db = seed();
    sampleRun.authenticate(db);
    const ok = await runLiveAll({ db, port: fakePort(), changed: () => {} });
    expect(ok).toBe(false);
    expect(db.sampleRun?.mode).toBe("simulated");
  });
});
