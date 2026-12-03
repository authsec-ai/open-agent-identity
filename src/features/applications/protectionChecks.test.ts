import { describe, expect, it } from "vitest";

import type { ResourceServerValidationCheck } from "@/app/api/resourceServersApi";

import { classifyProblem, headline, presentChecks } from "./protectionChecks";

const check = (key: string, status: string, message = "", observed?: string): ResourceServerValidationCheck => ({
  key,
  label: key,
  status,
  message,
  observed,
});

/** The result a sleeping Render server gives today: both server probes time out. */
const coldStart: ResourceServerValidationCheck[] = [
  check(
    "metadata",
    "failing",
    'Metadata fetch failed: Get "https://x.onrender.com/.well-known/oauth-protected-resource/mcp": context deadline exceeded (Client.Timeout exceeded while awaiting headers)',
    "https://x.onrender.com/.well-known/oauth-protected-resource/mcp",
  ),
  check("challenge", "failing", 'Challenge request failed: Post "https://x.onrender.com/mcp": http2: timeout awaiting response headers'),
  check("discovery", "failing", "Run discovery to populate tool and scope state."),
  check("default_access", "failing", "No default access policy is enabled."),
  check("client_registration", "passing", "Dynamic client registration is enabled; pre-registered clients are optional."),
  check("browser_login", "failing", "Browser login is not ready yet."),
  check("tools_list_filter", "failing", "Tool filtering is not ready yet."),
  check("tools_call_deny", "failing", "Blocked tool enforcement is not ready yet."),
];

describe("presentChecks", () => {
  it("groups the eight checks and counts only what can be fixed", () => {
    const p = presentChecks(coldStart);
    expect(p.server.map((c) => c.key)).toEqual(["metadata", "challenge"]);
    expect(p.setup.map((c) => c.key)).toEqual(["discovery", "default_access", "client_registration"]);
    expect(p.outcome.map((c) => c.key)).toEqual(["browser_login", "tools_list_filter", "tools_call_deny"]);
    // 7 failing checks, but 3 only follow from the others and the two server
    // timeouts share one cause.
    expect(p.toFix).toBe(3);
    expect(p.allPassing).toBe(false);
    expect(headline(p)).toBe("3 things to fix");
  });

  it("uses plain names and keeps the backend wording for technical details", () => {
    const [metadata] = presentChecks(coldStart).server;
    expect(metadata.title).toBe("Your server points apps to AuthSec");
    expect(metadata.caption).toBe("/.well-known/oauth-protected-resource");
    expect(metadata.message).toContain("context deadline exceeded");
    expect(metadata.observed).toContain("/.well-known/oauth-protected-resource/mcp");
  });

  it("explains a timeout once, as a server that may be waking up", () => {
    const [metadata, challenge] = presentChecks(coldStart).server;
    expect(metadata.fix).toMatch(/may be waking up/);
    expect(metadata.fix).not.toMatch(/deadline|Client\.Timeout/);
    expect(challenge.fix).toBe("Same cause as above. Once your server answers, this is checked too.");
    expect(challenge.action).toBeUndefined();
  });

  it("counts two different server problems separately", () => {
    const p = presentChecks([
      check("metadata", "failing", "Metadata endpoint returned 404."),
      check("challenge", "failing", "Unauthenticated MCP request returned 200 instead of 401."),
    ]);
    expect(p.toFix).toBe(2);
    expect(p.server[1].fix).toMatch(/let a call through/);
  });

  it("says what each outcome is waiting on", () => {
    const [browser, list, call] = presentChecks(coldStart).outcome;
    expect(browser.waitingOn).toEqual(["Your server points apps to AuthSec", "Your server blocks anyone not signed in"]);
    expect(list.waitingOn).toEqual(["AuthSec knows your tools"]);
    expect(call.waitingOn).toEqual(["AuthSec knows your tools"]);
  });

  it("gives each setup check the action that fixes it", () => {
    const [discovery, access, clients] = presentChecks(coldStart).setup;
    expect(discovery.action).toEqual({ kind: "link", label: "Open Tools", tab: "tools" });
    expect(access.action).toEqual({ kind: "link", label: "Choose a role", tab: "access-assignments" });
    expect(clients.passing).toBe(true);
    expect(clients.fix).toBeUndefined();
  });

  it("reports everything ready when all checks pass", () => {
    const p = presentChecks(coldStart.map((c) => ({ ...c, status: "passing" })));
    expect(p.allPassing).toBe(true);
    expect(p.toFix).toBe(0);
    expect(headline(p)).toBe("Everything's ready");
  });

  it("shows a check this console doesn't know with the backend's own wording", () => {
    const p = presentChecks([check("new_thing", "failing", "Something new needs doing.")]);
    expect(p.setup[0]).toMatchObject({ title: "new_thing", fix: "Something new needs doing.", passing: false });
    expect(p.toFix).toBe(1);
  });
});

describe("server problems", () => {
  const challengeFix = (message: string) => presentChecks([check("challenge", "failing", message)]).server[0].fix;
  const metadataFix = (message: string) => presentChecks([check("metadata", "failing", message)]).server[0].fix;

  it("tells apart the ways a server can fail", () => {
    expect(classifyProblem("dial tcp: lookup x: no such host")).toBe("unreachable");
    expect(classifyProblem("Metadata endpoint returned 404.")).toBe("not_found");
    expect(classifyProblem("Unauthenticated MCP request returned 200 instead of 401.")).toBe("lets_calls_through");
    expect(classifyProblem("401 response did not include a resource_metadata Bearer challenge.")).toBe("no_pointer");
  });

  it("explains each one in plain words", () => {
    expect(metadataFix("dial tcp: connection refused")).toMatch(/couldn't reach your server/);
    expect(metadataFix("Metadata endpoint returned 404.")).toMatch(/isn't sharing the AuthSec details/);
    expect(challengeFix("Unauthenticated MCP request returned 200 instead of 401.")).toBe(
      "Your server let a call through without sign-in (it answered 200). Make sure the AuthSec SDK protects your /mcp endpoint.",
    );
    expect(challengeFix("401 response did not include a resource_metadata Bearer challenge.")).toMatch(
      /doesn't point apps to AuthSec/,
    );
  });
});
