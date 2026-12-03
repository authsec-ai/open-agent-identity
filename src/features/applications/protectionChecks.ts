/**
 * Turns the backend's protection-check result (POST /applications/:id/validate)
 * into something a first-time user can act on.
 *
 * The backend sends eight checks with protocol names ("401 challenge",
 * "tools/call deny"). Three of them aren't checks of their own: they pass only
 * when others pass. Here each check gets a plain name, a one-line reason it
 * matters, a group (your server / AuthSec setup / what works), what it waits
 * on, a friendly failure message and the one action that fixes it. The
 * backend's own wording stays available as technical details.
 */

import type { ResourceServerValidationCheck } from "@/app/api/resourceServersApi";
import { DOCS } from "@/lib/docs";

export type CheckGroup = "server" | "setup" | "outcome";

export type CheckAction =
  | { kind: "link"; label: string; tab: string }
  | { kind: "scroll"; label: string; targetId: string };

/** Anchors on the setup page that a fix can scroll to. */
export const SETUP_ANCHORS = {
  deploy: "setup-deploy-server",
  registration: "setup-client-registration",
} as const;

interface CheckDefinition {
  title: string;
  /** Always shown: why this matters, in plain words. */
  why: string;
  /** The technical name, kept for developers and support. */
  caption: string;
  group: CheckGroup;
  /** Checks this one can't pass without (outcomes only). */
  dependsOn?: string[];
  action?: CheckAction;
  docs: string;
}

const DEPLOY_ACTION: CheckAction = {
  kind: "scroll",
  label: "See deploy steps",
  targetId: SETUP_ANCHORS.deploy,
};

export const CHECK_DEFINITIONS: Record<string, CheckDefinition> = {
  metadata: {
    title: "Your server points apps to AuthSec",
    why: "When Claude or VS Code connects, your server tells it to sign in through AuthSec.",
    caption: "/.well-known/oauth-protected-resource",
    group: "server",
    action: DEPLOY_ACTION,
    docs: DOCS.setupApplication,
  },
  challenge: {
    title: "Your server blocks anyone not signed in",
    why: "A call without sign-in is turned away instead of reaching your tools.",
    caption: "401 + WWW-Authenticate",
    group: "server",
    action: DEPLOY_ACTION,
    docs: DOCS.setupApplication,
  },
  discovery: {
    title: "AuthSec knows your tools",
    why: "AuthSec needs your list of tools to control who can use each one.",
    caption: "tool & scope discovery",
    group: "setup",
    action: { kind: "link", label: "Open Tools", tab: "tools" },
    docs: DOCS.toolInventory,
  },
  default_access: {
    title: "New users get a starting role",
    why: "Decides what someone can do the first time they sign in.",
    caption: "first-login access policy",
    group: "setup",
    action: { kind: "link", label: "Choose a role", tab: "access-assignments" },
    docs: DOCS.rolesAndAccess,
  },
  client_registration: {
    title: "Apps can connect",
    why: "Claude, Cursor and VS Code need a way to register before they can sign in.",
    caption: "dynamic / pre-registered clients",
    group: "setup",
    action: { kind: "scroll", label: "Registration settings", targetId: SETUP_ANCHORS.registration },
    docs: DOCS.clients,
  },
  browser_login: {
    title: "People can sign in from their app",
    why: "Connecting from Claude or VS Code opens a browser, they sign in, and they're back.",
    caption: "OAuth browser sign-in",
    group: "outcome",
    dependsOn: ["metadata", "challenge", "client_registration"],
    docs: DOCS.testApplication,
  },
  tools_list_filter: {
    title: "People see only the tools they're allowed",
    why: "When an app asks for the tool list, each person gets only their own tools.",
    caption: "tools/list filtering",
    group: "outcome",
    dependsOn: ["discovery", "client_registration"],
    docs: DOCS.testApplication,
  },
  tools_call_deny: {
    title: "Blocked tools can't be used",
    why: "A call to a tool someone isn't allowed to use is refused.",
    caption: "tools/call enforcement",
    group: "outcome",
    dependsOn: ["discovery"],
    docs: DOCS.testApplication,
  },
};

export type ProblemKind =
  | "timeout"
  | "unreachable"
  | "not_found"
  | "lets_calls_through"
  | "no_pointer"
  | "other";

/** Reads the backend's message for the kind of problem behind a failing server check. */
export function classifyProblem(message: string): ProblemKind {
  const m = message.toLowerCase();
  if (/timeout|deadline exceeded|timed out/.test(m)) return "timeout";
  if (/no such host|connection refused|dial tcp|network is unreachable|certificate|tls|eof|could not be constructed|url is invalid/.test(m))
    return "unreachable";
  if (/returned 404/.test(m)) return "not_found";
  if (/returned \d+ instead of 401/.test(m)) return "lets_calls_through";
  if (/did not include a resource_metadata/.test(m)) return "no_pointer";
  return "other";
}

const WAKING_UP =
  "Your server didn't answer in time. If it's on a free plan like Render's, it may be waking up: wait a minute, then check again.";
const UNREACHABLE =
  "We couldn't reach your server. Check that it's deployed and that the public URL in step 4 is right.";

function serverFix(key: string, message: string): string {
  const kind = classifyProblem(message);
  if (kind === "timeout") return WAKING_UP;
  if (kind === "unreachable") return UNREACHABLE;
  if (key === "metadata") {
    return kind === "not_found"
      ? "Your server is up but isn't sharing the AuthSec details yet. Make sure the AuthSec SDK is running in this server."
      : "Your server answered, but not with the AuthSec details. Make sure the AuthSec SDK is running in this server.";
  }
  if (kind === "lets_calls_through") {
    const code = /returned (\d+)/.exec(message)?.[1];
    return `Your server let a call through without sign-in${code ? ` (it answered ${code})` : ""}. Make sure the AuthSec SDK protects your /mcp endpoint.`;
  }
  if (kind === "no_pointer") {
    return "Your server asks for sign-in but doesn't point apps to AuthSec. Update to the latest AuthSec SDK.";
  }
  return "Your server didn't respond the way the AuthSec SDK does. Make sure the SDK is running in this server.";
}

const SETUP_FIXES: Record<string, string> = {
  discovery:
    "AuthSec doesn't know your tools yet. Your server's SDK sends them the first time it runs, or you can refresh them on the Tools tab.",
  default_access: "New users can sign in but can't use any tool. Pick the role they start with.",
  client_registration: "No app can connect yet. Turn on self-registration (DCR) below, or add a client.",
};

export function isPassing(status: string | undefined): boolean {
  return status === "passed" || status === "passing";
}

export interface PresentedCheck {
  key: string;
  title: string;
  why: string;
  caption: string;
  group: CheckGroup;
  passing: boolean;
  /** What to do, for a failing check you can fix. */
  fix?: string;
  /** Titles of the failing checks an outcome is waiting on. */
  waitingOn?: string[];
  action?: CheckAction;
  docs?: string;
  /** The backend's own wording, for technical details. */
  message: string;
  observed?: string;
}

export interface PresentedChecks {
  server: PresentedCheck[];
  setup: PresentedCheck[];
  outcome: PresentedCheck[];
  /** Failing checks you can act on (server and setup), not the outcomes that follow them. */
  toFix: number;
  allPassing: boolean;
}

export function presentChecks(checks: ResourceServerValidationCheck[]): PresentedChecks {
  const byKey = new Map(checks.map((c) => [c.key, c]));
  const result: PresentedChecks = { server: [], setup: [], outcome: [], toFix: 0, allPassing: true };

  for (const check of checks) {
    const def = CHECK_DEFINITIONS[check.key];
    const passing = isPassing(check.status);
    if (!passing) result.allPassing = false;

    // A check this console doesn't know yet: show the backend's own wording.
    if (!def) {
      result.setup.push({
        key: check.key,
        title: check.label,
        why: "",
        caption: check.key,
        group: "setup",
        passing,
        fix: passing ? undefined : check.message,
        message: check.message,
        observed: check.observed,
      });
      if (!passing) result.toFix += 1;
      continue;
    }

    const presented: PresentedCheck = {
      key: check.key,
      title: def.title,
      why: def.why,
      caption: def.caption,
      group: def.group,
      passing,
      action: def.action,
      docs: def.docs,
      message: check.message,
      observed: check.observed,
    };

    if (!passing) {
      if (def.group === "outcome") {
        const waiting = (def.dependsOn ?? [])
          .filter((dep) => !isPassing(byKey.get(dep)?.status))
          .map((dep) => CHECK_DEFINITIONS[dep]?.title ?? dep);
        if (waiting.length > 0) presented.waitingOn = waiting;
        else presented.fix = check.message;
      } else {
        presented.fix = def.group === "server" ? serverFix(check.key, check.message) : SETUP_FIXES[check.key] ?? check.message;
        result.toFix += 1;
      }
    }

    result[def.group].push(presented);
  }

  // A server that didn't answer fails both server checks for one reason: say it
  // once, and count it as one thing to fix.
  const [first, ...rest] = result.server.filter((c) => !c.passing);
  const sharedCause = first ? classifyProblem(first.message) : null;
  if (sharedCause === "timeout" || sharedCause === "unreachable") {
    for (const later of rest) {
      if (classifyProblem(later.message) !== sharedCause) continue;
      later.fix = "Same cause as above. Once your server answers, this is checked too.";
      later.action = undefined;
      result.toFix -= 1;
    }
  }

  return result;
}

/** Short headline for a finished check. */
export function headline(presented: PresentedChecks): string {
  if (presented.allPassing) return "Everything's ready";
  if (presented.toFix === 0) return "Almost there";
  return `${presented.toFix} ${presented.toFix === 1 ? "thing" : "things"} to fix`;
}
