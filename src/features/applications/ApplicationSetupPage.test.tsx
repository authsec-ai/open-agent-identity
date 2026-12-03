import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ResourceServer } from "@/app/api/resourceServersApi";
import type { SDKManifestStatusResponse } from "@/app/api/setupWizardApi";

const application = {
  id: "app-1",
  name: "Weather MCP",
  resource_uri: "https://mcp.example.com/mcp",
  public_base_url: "https://mcp.example.com",
  protected_base_path: "/mcp",
  scopes_supported: [],
  registration_modes: ["dcr"],
  last_validation_status: "",
} as unknown as ResourceServer;

let manifest: SDKManifestStatusResponse | undefined;

vi.mock("./useApplicationContext", () => ({ useApplicationContext: () => ({ application }) }));
vi.mock("@/app/api/setupWizardApi", () => ({
  useGetSDKManifestStatusQuery: () => ({ data: manifest, isLoading: false }),
}));
vi.mock("@/app/api/resourceServersApi", () => ({
  useRotateResourceServerSecretMutation: () => [vi.fn(), { isLoading: false }],
  useValidateResourceServerMutation: () => [vi.fn(), { isLoading: false }],
  useUpdateResourceServerMutation: () => [vi.fn(), { isLoading: false }],
}));

import ApplicationSetupPage from "./ApplicationSetupPage";

function renderPage(entry = "/applications/app-1/setup?lang=python&os=pwsh") {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <ApplicationSetupPage />
    </MemoryRouter>,
  );
}

const step = (title: string) => screen.getByRole("region", { name: title });
const stepButton = (title: string) => within(step(title)).getByRole("button", { name: new RegExp(title) });

const success = { id: "m1", rs_id: "app-1", attempted_at: "2026-12-03T10:00:00Z", status: "success", tool_count: 4 };

beforeEach(() => {
  manifest = undefined;
  window.localStorage.clear();
});

describe("ApplicationSetupPage", () => {
  it("shows four steps with the first one open", () => {
    renderPage();
    expect(screen.getByRole("heading", { level: 2, name: "Connect your server" })).toBeInTheDocument();
    for (const title of ["Add AuthSec to your code", "Add your settings", "Deploy to https://mcp.example.com/mcp", "Check it's protected"]) {
      expect(step(title)).toBeInTheDocument();
    }
    expect(stepButton("Add AuthSec to your code")).toHaveAttribute("aria-expanded", "true");
    expect(stepButton("Add your settings")).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("progressbar", { name: "Setup progress" })).toHaveAttribute("aria-valuenow", "0");
    expect(screen.getByRole("button", { name: /Show me how it's done/ })).toBeInTheDocument();
  });

  it("puts the SDK picker beside the install choice and leads with one prompt to copy", () => {
    renderPage();
    const sdk = step("Add AuthSec to your code");
    expect(within(within(sdk).getByRole("tablist", { name: "Supported SDKs" })).getByRole("tab", { name: "Python" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(within(sdk).getByRole("tablist", { name: "How to install" })).toBeInTheDocument();
    expect(within(sdk).getByRole("button", { name: /Copy prompt/ })).toBeInTheDocument();
    expect(within(sdk).queryByText(/You are integrating AuthSec/)).not.toBeInTheDocument();
  });

  it("moves to the settings step, with the format picker inside it, after Done", () => {
    renderPage();
    fireEvent.click(within(step("Add AuthSec to your code")).getByRole("button", { name: /Done, next step/ }));
    expect(stepButton("Add your settings")).toHaveAttribute("aria-expanded", "true");
    const format = within(step("Add your settings")).getByRole("tablist", { name: "Format" });
    expect(within(format).getByRole("tab", { name: "PowerShell" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("progressbar", { name: "Setup progress" })).toHaveAttribute("aria-valuenow", "1");
  });

  it("starts on the Go SDK and a .env file when the link doesn't choose", () => {
    renderPage("/applications/app-1/setup");
    const sdk = within(step("Add AuthSec to your code")).getByRole("tablist", { name: "Supported SDKs" });
    expect(within(sdk).getByRole("tab", { name: "Go" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(stepButton("Add your settings"));
    const format = within(step("Add your settings")).getByRole("tablist", { name: "Format" });
    expect(within(format).getByRole("tab", { name: ".env file" })).toHaveAttribute("aria-selected", "true");
  });

  it("ticks the first two steps when the server checks in", () => {
    manifest = { last_attempt: success, last_success: success, never_seen: false };
    renderPage();
    expect(screen.getByText("Server connected")).toBeInTheDocument();
    expect(within(step("Add your settings")).getByText("Your server has its settings.")).toBeInTheDocument();
    expect(stepButton("Deploy to https://mcp.example.com/mcp")).toHaveAttribute("aria-expanded", "true");
  });

  it("shows the address from Create as text, with fields only after Address changed?", () => {
    manifest = { last_attempt: success, last_success: success, never_seen: false };
    renderPage();
    const deploy = step("Deploy to https://mcp.example.com/mcp");
    expect(within(deploy).queryByLabelText("Public address")).not.toBeInTheDocument();
    fireEvent.click(within(deploy).getAllByRole("button", { name: "Address changed?" })[0]);
    expect(within(deploy).getByLabelText("Public address")).toHaveValue("https://mcp.example.com");
    expect(within(deploy).getByRole("button", { name: "Save address" })).toBeDisabled();
  });

  it("flags a wrong secret and sends the person to the settings step", () => {
    const bad = { ...success, id: "m2", attempted_at: "2026-12-03T11:00:00Z", status: "auth_failed" };
    manifest = { last_attempt: bad, last_success: null, never_seen: false };
    renderPage();
    expect(screen.getByText("Your server checked in with the wrong secret")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Fix it" }));
    expect(within(step("Add your settings")).getByRole("button", { name: /Make a new secret/ })).toBeInTheDocument();
  });
});
