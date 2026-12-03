import { describe, expect, it } from "vitest";

import type { ManifestAttempt } from "@/app/api/setupWizardApi";

import { serverSignal } from "./serverSignal";

const attempt = (status: string, at: string, extra: Partial<ManifestAttempt> = {}): ManifestAttempt => ({
  id: at,
  rs_id: "app-1",
  attempted_at: at,
  status,
  ...extra,
});

describe("serverSignal", () => {
  it("waits when the server has never checked in", () => {
    expect(serverSignal(undefined)).toEqual({ kind: "waiting" });
    expect(serverSignal({ last_attempt: null, last_success: null, never_seen: true })).toEqual({ kind: "waiting" });
  });

  it("is connected after a successful check-in", () => {
    const ok = attempt("success", "2026-12-03T10:00:00Z", { tool_count: 4 });
    expect(serverSignal({ last_attempt: ok, last_success: ok, never_seen: false })).toEqual({
      kind: "connected",
      toolCount: 4,
      at: "2026-12-03T10:00:00Z",
    });
  });

  it("reports a wrong secret when that's the latest attempt", () => {
    const ok = attempt("success", "2026-12-03T10:00:00Z");
    const bad = attempt("auth_failed", "2026-12-03T11:00:00Z", { reason: "invalid credentials" });
    expect(serverSignal({ last_attempt: bad, last_success: ok, never_seen: false })).toEqual({
      kind: "rejected",
      at: "2026-12-03T11:00:00Z",
    });
  });

  it("explains other failed check-ins in plain words", () => {
    const empty = attempt("empty_tool_list", "2026-12-03T11:00:00Z");
    const signal = serverSignal({ last_attempt: empty, last_success: null, never_seen: false });
    expect(signal).toMatchObject({ kind: "failed" });
    expect(signal.kind === "failed" && signal.reason).toMatch(/empty tool list/);
  });
});
