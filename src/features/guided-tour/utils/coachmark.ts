/**
 * Where a coachmark card goes: beside the highlighted element, on the side the
 * step prefers when it fits, otherwise the side with the most room, always kept
 * inside the viewport. Pure, so it can be tested without a browser.
 */

export type Side = "top" | "bottom" | "left" | "right";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CoachmarkPlacement {
  left: number;
  top: number;
  side: Side;
}

const GAP = 12;
const MARGIN = 12;

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, Math.max(min, max)));

function fits(side: Side, target: Rect, card: { width: number; height: number }, vw: number, vh: number): boolean {
  switch (side) {
    case "right":
      return target.x + target.width + GAP + card.width + MARGIN <= vw;
    case "left":
      return target.x - GAP - card.width - MARGIN >= 0;
    case "bottom":
      return target.y + target.height + GAP + card.height + MARGIN <= vh;
    case "top":
      return target.y - GAP - card.height - MARGIN >= 0;
  }
}

function room(side: Side, target: Rect, vw: number, vh: number): number {
  switch (side) {
    case "right":
      return vw - (target.x + target.width);
    case "left":
      return target.x;
    case "bottom":
      return vh - (target.y + target.height);
    case "top":
      return target.y;
  }
}

/** Places a card of `card` size next to `target` in a `vw` x `vh` viewport. */
export function placeCoachmark(
  target: Rect,
  card: { width: number; height: number },
  vw: number,
  vh: number,
  preferred: Side = "right",
): CoachmarkPlacement {
  const order: Side[] = [preferred, "right", "bottom", "left", "top"].filter((s, i, a) => a.indexOf(s) === i) as Side[];
  const side =
    order.find((s) => fits(s, target, card, vw, vh)) ??
    [...order].sort((a, b) => room(b, target, vw, vh) - room(a, target, vw, vh))[0];

  let left: number;
  let top: number;
  if (side === "right" || side === "left") {
    left = side === "right" ? target.x + target.width + GAP : target.x - GAP - card.width;
    // Line the card's top up with the element's top, like the sidebar example.
    top = target.y;
  } else {
    top = side === "bottom" ? target.y + target.height + GAP : target.y - GAP - card.height;
    left = target.x + target.width / 2 - card.width / 2;
  }
  return {
    side,
    left: clamp(left, MARGIN, vw - card.width - MARGIN),
    top: clamp(top, MARGIN, vh - card.height - MARGIN),
  };
}
