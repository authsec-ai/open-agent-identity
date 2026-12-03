/**
 * Which setup step is done, which is the one to do now, and which come later.
 *
 * What AuthSec can observe:
 * - the SDK sent its tool list (the manifest): the SDK is in a running server
 *   that has its settings, so the first two steps are done;
 * - the protection check passed: the deployed server answers, is locked, and
 *   points apps to AuthSec. That only happens with everything in place.
 *
 * Steps 1–3 can also be ticked by the person ("Done, next step"), since AuthSec
 * can't see code being written. Step 4 is only ever done by a passing check.
 */

import type { SetupStepState } from "./components/SetupStep";

export const SETUP_STEP_IDS = {
  sdk: "setup-step-sdk",
  env: "setup-step-env",
  deploy: "setup-deploy-server",
  verify: "setup-step-verify",
} as const;

export type SetupStepKey = keyof typeof SETUP_STEP_IDS;

export const SETUP_STEP_ORDER: SetupStepKey[] = ["sdk", "env", "deploy", "verify"];

export const SETUP_STEP_TITLES: Record<SetupStepKey, string> = {
  sdk: "Add AuthSec to your code",
  env: "Add your settings",
  /** The page shows "Deploy to <address>" when the app has one. */
  deploy: "Deploy your server",
  verify: "Check it's protected",
};

/** One line on what the step asks for, shown while it's closed and not done. */
export const SETUP_STEP_HINTS: Record<SetupStepKey, string> = {
  sdk: "Paste one prompt into your coding agent, or install the SDK by hand.",
  env: "Copy this app's settings into your server's environment.",
  deploy: "Deploy your code so your address answers.",
  verify: "AuthSec tries your server the way a real app would.",
};

/** Steps the person ticked themselves. The check can't be ticked by hand. */
export type ConfirmedSteps = Partial<Record<Exclude<SetupStepKey, "verify">, boolean>>;

export function computeSetupSteps({
  manifestReceived,
  protectionPassed,
  confirmed = {},
}: {
  manifestReceived: boolean;
  protectionPassed: boolean;
  confirmed?: ConfirmedSteps;
}): Record<SetupStepKey, SetupStepState> {
  const seen = manifestReceived || protectionPassed;
  const done: Record<SetupStepKey, boolean> = {
    sdk: seen || Boolean(confirmed.sdk),
    env: seen || Boolean(confirmed.env),
    deploy: protectionPassed || Boolean(confirmed.deploy),
    verify: protectionPassed,
  };

  const states = {} as Record<SetupStepKey, SetupStepState>;
  let activeGiven = false;
  for (const key of SETUP_STEP_ORDER) {
    if (done[key]) {
      states[key] = "done";
    } else if (!activeGiven) {
      states[key] = "active";
      activeGiven = true;
    } else {
      states[key] = "todo";
    }
  }
  return states;
}

/** The step to do now, or null when everything is done. */
export function activeStep(states: Record<SetupStepKey, SetupStepState>): SetupStepKey | null {
  return SETUP_STEP_ORDER.find((key) => states[key] === "active") ?? null;
}

export function doneCount(states: Record<SetupStepKey, SetupStepState>): number {
  return SETUP_STEP_ORDER.filter((key) => states[key] === "done").length;
}

export function stepAfter(key: SetupStepKey): SetupStepKey | null {
  return SETUP_STEP_ORDER[SETUP_STEP_ORDER.indexOf(key) + 1] ?? null;
}

/** The step whose anchor this is, for fix links that point at a step. */
export function stepForAnchor(id: string): SetupStepKey | null {
  return SETUP_STEP_ORDER.find((key) => SETUP_STEP_IDS[key] === id) ?? null;
}

// ── Ticked steps, remembered per application in this browser ───────────────

const storageKey = (applicationId: string) => `authsec.setup.confirmed.${applicationId}`;

export function loadConfirmedSteps(applicationId: string): ConfirmedSteps {
  try {
    const raw = window.localStorage.getItem(storageKey(applicationId));
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? (parsed as ConfirmedSteps) : {};
  } catch {
    return {};
  }
}

export function saveConfirmedSteps(applicationId: string, confirmed: ConfirmedSteps): void {
  try {
    window.localStorage.setItem(storageKey(applicationId), JSON.stringify(confirmed));
  } catch {
    // Private mode or blocked storage: ticks last until the page reloads.
  }
}
