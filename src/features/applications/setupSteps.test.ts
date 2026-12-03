import { beforeEach, describe, expect, it } from "vitest";

import {
  activeStep,
  computeSetupSteps,
  doneCount,
  loadConfirmedSteps,
  saveConfirmedSteps,
  stepAfter,
  stepForAnchor,
} from "./setupSteps";

describe("computeSetupSteps", () => {
  it("starts on adding AuthSec to the code", () => {
    const steps = computeSetupSteps({ manifestReceived: false, protectionPassed: false });
    expect(steps).toEqual({ sdk: "active", env: "todo", deploy: "todo", verify: "todo" });
    expect(activeStep(steps)).toBe("sdk");
    expect(doneCount(steps)).toBe(0);
  });

  it("ticks the code and settings steps once the server checks in", () => {
    expect(computeSetupSteps({ manifestReceived: true, protectionPassed: false })).toEqual({
      sdk: "done",
      env: "done",
      deploy: "active",
      verify: "todo",
    });
  });

  it("lets the person tick steps 1–3, but never the check", () => {
    const steps = computeSetupSteps({
      manifestReceived: false,
      protectionPassed: false,
      confirmed: { sdk: true, env: true, deploy: true },
    });
    expect(steps).toEqual({ sdk: "done", env: "done", deploy: "done", verify: "active" });
    expect(doneCount(steps)).toBe(3);
  });

  it("finishes everything when the check passes", () => {
    const steps = computeSetupSteps({ manifestReceived: false, protectionPassed: true });
    expect(steps).toEqual({ sdk: "done", env: "done", deploy: "done", verify: "done" });
    expect(activeStep(steps)).toBeNull();
  });
});

describe("step helpers", () => {
  it("finds the next step and the step behind an anchor", () => {
    expect(stepAfter("sdk")).toBe("env");
    expect(stepAfter("verify")).toBeNull();
    expect(stepForAnchor("setup-deploy-server")).toBe("deploy");
    expect(stepForAnchor("somewhere-else")).toBeNull();
  });
});

describe("ticked steps", () => {
  beforeEach(() => window.localStorage.clear());

  it("are remembered per application", () => {
    saveConfirmedSteps("app-1", { sdk: true });
    expect(loadConfirmedSteps("app-1")).toEqual({ sdk: true });
    expect(loadConfirmedSteps("app-2")).toEqual({});
  });

  it("come back empty when storage holds junk", () => {
    window.localStorage.setItem("authsec.setup.confirmed.app-1", "{not json");
    expect(loadConfirmedSteps("app-1")).toEqual({});
  });
});
