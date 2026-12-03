import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import type { ResourceServerValidationCheck } from "@/app/api/resourceServersApi";

import { ProtectionCheckResults } from "./ProtectionCheckResults";

const checks: ResourceServerValidationCheck[] = [
  { key: "metadata", label: "Metadata URL", status: "failing", message: "Metadata fetch failed: context deadline exceeded" },
  { key: "challenge", label: "401 challenge", status: "failing", message: "Challenge request failed: timeout awaiting response headers" },
  { key: "discovery", label: "Discovery snapshot", status: "failing", message: "Run discovery to populate tool and scope state." },
  { key: "default_access", label: "Default access policy", status: "failing", message: "No default access policy is enabled." },
  { key: "client_registration", label: "Client registration", status: "passing", message: "Dynamic client registration is enabled." },
  { key: "browser_login", label: "Browser login", status: "failing", message: "Browser login is not ready yet." },
  { key: "tools_list_filter", label: "tools/list filter", status: "failing", message: "Tool filtering is not ready yet." },
  { key: "tools_call_deny", label: "tools/call deny", status: "failing", message: "Blocked tool enforcement is not ready yet." },
];

function renderResults(onRecheck = vi.fn()) {
  render(
    <MemoryRouter>
      <ProtectionCheckResults applicationId="app-1" checks={checks} onRecheck={onRecheck} rechecking={false} />
    </MemoryRouter>,
  );
  return onRecheck;
}

const row = (key: string) => document.querySelector(`[data-check="${key}"]`) as HTMLElement;

describe("ProtectionCheckResults", () => {
  it("leads with the number of things to fix, not the number of failing checks", () => {
    renderResults();
    expect(screen.getByRole("heading", { name: "3 things to fix" })).toBeInTheDocument();
  });

  it("shows plain names in three groups", () => {
    renderResults();
    expect(screen.getByText("Your server")).toBeInTheDocument();
    expect(screen.getByText("AuthSec setup")).toBeInTheDocument();
    expect(screen.getByText("What works once that's done")).toBeInTheDocument();
    expect(screen.getByText("Your server points apps to AuthSec")).toBeInTheDocument();
    expect(screen.queryByText("Metadata URL")).not.toBeInTheDocument();
  });

  it("explains a failing check and links to its fix", () => {
    renderResults();
    const access = within(row("default_access"));
    expect(access.getByText("Decides what someone can do the first time they sign in.")).toBeInTheDocument();
    expect(access.getByRole("link", { name: /Choose a role/ })).toHaveAttribute("href", "/applications/app-1/access-assignments");
    expect(within(row("discovery")).getByRole("link", { name: /Open Tools/ })).toHaveAttribute("href", "/applications/app-1/tools");
  });

  it("keeps the backend's wording under technical details", () => {
    renderResults();
    const metadata = within(row("metadata"));
    expect(metadata.getByText(/may be waking up/)).toBeInTheDocument();
    expect(metadata.getByText("Technical details")).toBeInTheDocument();
    expect(metadata.getByText("Metadata fetch failed: context deadline exceeded")).not.toBeVisible();
  });

  it("shows outcomes as waiting on the checks they need", () => {
    renderResults();
    expect(within(row("tools_call_deny")).getByText("Waiting on: AuthSec knows your tools")).toBeInTheDocument();
  });

  it("runs the check again", () => {
    const onRecheck = renderResults();
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    expect(onRecheck).toHaveBeenCalledOnce();
  });
});
