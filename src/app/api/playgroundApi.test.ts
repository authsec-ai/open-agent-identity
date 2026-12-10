import { describe, expect, it } from "vitest";
import { isPlaygroundUnavailable, nextRunStep, playgroundErrorMessage, type PlaygroundRun, type RunStep } from "./playgroundApi";

const done: RunStep = { status: "done", at: "2026-12-10T10:00:00Z" };
const failed: RunStep = { status: "failed", at: "2026-12-10T10:00:00Z", error: "access_denied" };

const run = (steps: PlaygroundRun["steps"]): PlaygroundRun => ({
  id: "run-1",
  person: "sam",
  steps,
  has_token: false,
  expires_at: "2026-12-10T10:30:00Z",
  created_at: "2026-12-10T10:00:00Z",
});

describe("nextRunStep", () => {
  it("starts with sign-in when there is no run", () => {
    expect(nextRunStep(undefined)).toBe("sign_in");
  });

  it("walks the steps in order", () => {
    expect(nextRunStep(run({}))).toBe("sign_in");
    expect(nextRunStep(run({ sign_in: done }))).toBe("id_jag");
    expect(nextRunStep(run({ sign_in: done, id_jag: done }))).toBe("token");
    expect(nextRunStep(run({ sign_in: done, id_jag: done, token: done }))).toBe("revoke");
    expect(nextRunStep(run({ sign_in: done, id_jag: done, token: done, revoke: done }))).toBeNull();
  });

  it("offers a failed step again", () => {
    expect(nextRunStep(run({ sign_in: done, id_jag: failed }))).toBe("id_jag");
  });
});

describe("playground errors", () => {
  it("treats 404 (switched off) and 403 (not an admin) as unavailable", () => {
    expect(isPlaygroundUnavailable({ status: 404 })).toBe(true);
    expect(isPlaygroundUnavailable({ status: 403 })).toBe(true);
    expect(isPlaygroundUnavailable({ status: 503 })).toBe(false);
    expect(isPlaygroundUnavailable(undefined)).toBe(false);
  });

  it("prefers the server's error_description", () => {
    expect(playgroundErrorMessage({ status: 409, data: { error: "step_out_of_order", error_description: "Do the earlier steps first." } })).toBe(
      "Do the earlier steps first.",
    );
    expect(playgroundErrorMessage({ status: 410, data: { error: "run_expired" } })).toBe("run_expired");
    expect(playgroundErrorMessage({ status: "FETCH_ERROR" })).toBe("Request failed (FETCH_ERROR)");
  });
});
