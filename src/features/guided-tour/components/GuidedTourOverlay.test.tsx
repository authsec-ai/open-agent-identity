import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GuidedTourProvider } from "../context/GuidedTourProvider";
import { useGuidedTour } from "../hooks/useGuidedTour";
import { TourStorage } from "../utils/tourStorage";
import { GuidedTourOverlay } from "./GuidedTourOverlay";

const TOUR = "console-onboarding";

/** The page the tour walks over: every element the onboarding steps point at. */
function FakeConsole() {
  const { startTour } = useGuidedTour();
  return (
    <div>
      <nav>
        <div data-tour-id="nav-applications">Applications</div>
        <div data-tour-id="nav-group-workspace">Workspace</div>
        <div data-tour-id="nav-group-authz">Authz</div>
        <div data-tour-id="nav-group-monitor">Monitor</div>
        <div data-tour-id="user-menu">admin</div>
      </nav>
      <header>
        <a data-tour-id="page-docs" href="#docs">
          Docs
        </a>
        <span data-tour-id="try-sample">Provision test app</span>
      </header>
      <button type="button" onClick={() => startTour(TOUR)}>
        start
      </button>
    </div>
  );
}

function renderTour() {
  return render(
    <GuidedTourProvider>
      <FakeConsole />
      <GuidedTourOverlay />
    </GuidedTourProvider>,
  );
}

/** Lets the overlay's per-frame tracking run. */
async function frames(n = 3) {
  for (let i = 0; i < n; i++) {
    await act(async () => {
      vi.advanceTimersByTime(20);
    });
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  TourStorage.resetTour(TOUR);
  // jsdom lays nothing out: give every element a box so it counts as on screen.
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 20, y: 120, left: 20, top: 120, width: 200, height: 40, right: 220, bottom: 160, toJSON: () => ({}),
  } as DOMRect);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 16) as unknown as number);
  vi.stubGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("console onboarding tour", () => {
  it("opens on a centred welcome with the step count, Skip and Next", async () => {
    renderTour();
    fireEvent.click(screen.getByText("start"));
    await frames();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Welcome to AuthSec")).toBeInTheDocument();
    expect(screen.getByText("1/8")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Skip" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toHaveFocus();
  });

  it("steps onto the sidebar with Next and the arrow keys, and back with ←", async () => {
    renderTour();
    fireEvent.click(screen.getByText("start"));
    await frames();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await frames();
    expect(screen.getByText("Start with an application")).toBeInTheDocument();
    expect(screen.getByText("2/8")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "ArrowRight" });
    await frames();
    expect(screen.getByText("Who can call it")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "ArrowLeft" });
    await frames();
    expect(screen.getByText("Start with an application")).toBeInTheDocument();
  });

  it("ends with Done on the last step and doesn't start again", async () => {
    renderTour();
    fireEvent.click(screen.getByText("start"));
    await frames();
    for (let i = 0; i < 7; i++) {
      fireEvent.keyDown(document, { key: "ArrowRight" });
      await frames();
    }
    expect(screen.getByText("8/8")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await frames();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(TourStorage.shouldShowTour(TOUR)).toBe(false);
  });

  it("closes on Skip or Esc and remembers it", async () => {
    renderTour();
    fireEvent.click(screen.getByText("start"));
    await frames();
    fireEvent.keyDown(document, { key: "Escape" });
    await frames();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(TourStorage.shouldShowTour(TOUR)).toBe(false);
  });
});
