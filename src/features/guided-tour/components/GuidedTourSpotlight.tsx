import type { SpotlightPosition } from "../types";

/** The blue outline around the highlighted element, sitting on the edge of the dimmed overlay's hole. */
export function GuidedTourSpotlight({ position, animate = true }: { position: SpotlightPosition; animate?: boolean }) {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute border-2 border-[#1a8cff] shadow-[0_0_0_4px_rgba(26,140,255,0.18),0_0_24px_rgba(26,140,255,0.35)]"
      style={{
        left: position.x,
        top: position.y,
        width: position.width,
        height: position.height,
        borderRadius: position.borderRadius,
        transition: animate ? "left 250ms ease-out, top 250ms ease-out, width 250ms ease-out, height 250ms ease-out" : "none",
      }}
    />
  );
}
