import { describe, expect, it } from "vitest";
import { shouldRedirectToWorkspace } from "./workspaceRedirect";

describe("shouldRedirectToWorkspace", () => {
  it("keeps the existing behaviour on the app that hosts workspaces", () => {
    expect(shouldRedirectToWorkspace("app.authsec.ai", "acme.app.authsec.ai")).toBe(true);
    expect(shouldRedirectToWorkspace("globex.app.authsec.ai", "acme.app.authsec.ai")).toBe(true);
  });

  it("stays put on a different app on the same company domain", () => {
    expect(shouldRedirectToWorkspace("oai.authsec.ai", "acme.app.authsec.ai")).toBe(false);
    expect(shouldRedirectToWorkspace("oai.authsec.ai", "app.authsec.ai")).toBe(false);
  });

  it("does not redirect when already on the workspace domain or with no domain", () => {
    expect(shouldRedirectToWorkspace("acme.app.authsec.ai", "acme.app.authsec.ai")).toBe(false);
    expect(shouldRedirectToWorkspace("oai.authsec.ai", "")).toBe(false);
    expect(shouldRedirectToWorkspace("oai.authsec.ai", undefined)).toBe(false);
  });

  it("never redirects from local dev hosts", () => {
    expect(shouldRedirectToWorkspace("localhost", "acme.app.authsec.ai")).toBe(false);
    expect(shouldRedirectToWorkspace("127.0.0.1", "acme.app.authsec.ai")).toBe(false);
  });

  it("stays on an unrelated custom domain", () => {
    expect(shouldRedirectToWorkspace("auth.customer.com", "acme.app.authsec.ai")).toBe(false);
  });
});
