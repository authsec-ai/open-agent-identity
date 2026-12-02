import { describe, expect, it } from "vitest";

import { placeCoachmark } from "./coachmark";

const card = { width: 340, height: 160 };
const VW = 1440;
const VH = 900;

describe("placeCoachmark", () => {
  it("puts the card to the right of a sidebar group, top-aligned with it", () => {
    const sidebarGroup = { x: 16, y: 120, width: 220, height: 260 };
    expect(placeCoachmark(sidebarGroup, card, VW, VH, "right")).toEqual({ side: "right", left: 16 + 220 + 12, top: 120 });
  });

  it("goes below a header button when asked, centred on it", () => {
    const button = { x: 1100, y: 10, width: 140, height: 32 };
    const p = placeCoachmark(button, card, VW, VH, "bottom");
    expect(p.side).toBe("bottom");
    expect(p.top).toBe(10 + 32 + 12);
    expect(p.left).toBe(1100 + 70 - 170);
  });

  it("flips to another side when the preferred one doesn't fit", () => {
    const nearRightEdge = { x: 1300, y: 300, width: 120, height: 40 };
    const p = placeCoachmark(nearRightEdge, card, VW, VH, "right");
    expect(p.side).not.toBe("right");
  });

  it("never leaves the viewport", () => {
    const lowItem = { x: 16, y: 860, width: 220, height: 36 };
    const p = placeCoachmark(lowItem, card, VW, VH, "right");
    expect(p.top + card.height).toBeLessThanOrEqual(VH - 12);
    expect(p.left).toBeGreaterThanOrEqual(12);
  });

  it("still returns a position on a phone-sized screen", () => {
    const p = placeCoachmark({ x: 10, y: 200, width: 300, height: 50 }, { width: 340, height: 160 }, 375, 812, "right");
    expect(p.left).toBeGreaterThanOrEqual(12);
    expect(p.top).toBeGreaterThanOrEqual(12);
  });
});
