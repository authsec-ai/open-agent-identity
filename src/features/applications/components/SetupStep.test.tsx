import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SetupStep, type SetupStepState } from "./SetupStep";

function renderStep(state: SetupStepState, open: boolean, extra: { onToggle?: () => void; onNext?: () => void } = {}) {
  return render(
    <SetupStep
      id="setup-step-env"
      number={2}
      title="Add your settings"
      state={state}
      open={open}
      onToggle={extra.onToggle ?? (() => {})}
      hint="Copy this app's settings into your server's environment."
      summary="You added the settings."
      nextLabel="Done, next step"
      onNext={extra.onNext}
    >
      <p>Body text</p>
    </SetupStep>,
  );
}

describe("SetupStep", () => {
  it("shows what the step asks for while closed", () => {
    renderStep("todo", false);
    expect(screen.getByRole("region", { name: "Add your settings" })).toBeInTheDocument();
    expect(screen.getByText("Copy this app's settings into your server's environment.")).toBeInTheDocument();
    expect(screen.queryByText("Body text")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add your settings/ })).toHaveAttribute("aria-expanded", "false");
  });

  it("shows what was done once done, and opens from its header", () => {
    const onToggle = vi.fn();
    renderStep("done", false, { onToggle });
    expect(screen.getByText("You added the settings.")).toBeInTheDocument();
    expect(screen.getByText("Done")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Add your settings/ }));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("marks the step to do now and ends it with the next-step button", () => {
    const onNext = vi.fn();
    renderStep("active", true, { onNext });
    expect(screen.getByText("Do this now")).toBeInTheDocument();
    expect(screen.getByText("Body text")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Done, next step/ }));
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});
