import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import type { Readiness } from "../types";
import { dotTitle } from "../readinessDots";
import { ApplicationDetailTabs } from "./ApplicationDetailTabs";

const area = (state: Readiness["protection"]["state"], status: string) => ({ state, status });

const readiness: Readiness = {
  protection: area("err", "Not checked"),
  tools: area("none", "Not started"),
  access: area("warn", "No default role"),
  clients: area("ok", "Self-registration on"),
  test: area("none", "Not started"),
  launch: area("warn", "2 gates left"),
};

describe("ApplicationDetailTabs", () => {
  it("says what a dot means in the tooltip", () => {
    expect(dotTitle("Setup", "err", "Not checked")).toBe("Setup · Blocked · Not checked");
    expect(dotTitle("Tools", "none", "Not started")).toBe("Tools · Not started");
  });

  it("gives each dot words for screen readers", () => {
    render(
      <MemoryRouter>
        <ApplicationDetailTabs applicationId="app-1" readiness={readiness} />
      </MemoryRouter>,
    );
    // jsdom has no layout, so the accessible name may get a space before the colon.
    expect(screen.getByRole("tab", { name: /^Setup\s?: Blocked$/ })).toHaveAttribute("title", "Setup · Blocked · Not checked");
    expect(screen.getByRole("tab", { name: /^Access\s?: Needs attention$/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Connections" })).toBeInTheDocument();
  });
});
