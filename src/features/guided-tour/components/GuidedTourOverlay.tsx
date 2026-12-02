import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useGuidedTour } from "../hooks/useGuidedTour";
import type { SpotlightPosition } from "../types";
import { placeCoachmark, type CoachmarkPlacement, type Side } from "../utils/coachmark";
import { calculateSpotlightPosition, getTargetElement, scrollIntoViewIfNeeded } from "../utils/positioning";
import { GuidedTourContent } from "./GuidedTourContent";
import { GuidedTourSpotlight } from "./GuidedTourSpotlight";

function sameRect(a: SpotlightPosition | null, b: SpotlightPosition | null): boolean {
  if (!a || !b) return a === b;
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height && a.borderRadius === b.borderRadius;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches));
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
}

/**
 * The guided tour on screen: the page dimmed except a rounded hole around the
 * step's element, a blue outline around that hole, and a coachmark card beside
 * it. A step without a target shows the card in the middle of the screen.
 */
export function GuidedTourOverlay() {
  const { isActive, currentStep, nextStep, skipTour, previousStep, getCurrentTourConfig, getCurrentStepConfig } = useGuidedTour();
  const tourConfig = getCurrentTourConfig();
  const stepConfig = getCurrentStepConfig();
  const reducedMotion = usePrefersReducedMotion();

  const [hole, setHole] = useState<SpotlightPosition | null>(null);
  const [placement, setPlacement] = useState<CoachmarkPlacement | null>(null);
  const [ready, setReady] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  const centered = !stepConfig?.target || stepConfig.position === "center";

  // Find the element, bring it into view, then follow it every frame: the
  // sidebar animates and pages re-render, so a one-off measurement drifts.
  useEffect(() => {
    if (!isActive || !stepConfig) return;
    setReady(false);
    setHole(null);
    if (centered) {
      setReady(true);
      return;
    }
    const target = stepConfig.target!;
    let frame = 0;
    let missingFrames = 0;
    let started = false;

    const tick = () => {
      const el = getTargetElement(target);
      const visible = el && el.getClientRects().length > 0;
      if (!visible) {
        // Give a lazily rendered element a moment; then move on rather than hang.
        missingFrames += 1;
        if (missingFrames > 90) {
          nextStep();
          return;
        }
      } else {
        if (!started) {
          scrollIntoViewIfNeeded(target);
          started = true;
        }
        const next = calculateSpotlightPosition(target, stepConfig.spotlightPadding ?? 6);
        setHole((prev) => (sameRect(prev, next) ? prev : next));
        setReady(true);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [isActive, stepConfig, centered, nextStep]);

  // Place the card once its real size is known, and again whenever the hole moves.
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const size = { width: card.offsetWidth, height: card.offsetHeight };
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (centered || !hole) {
      setPlacement({ side: "bottom", left: (vw - size.width) / 2, top: (vh - size.height) / 2 });
      return;
    }
    const preferred: Side = stepConfig?.position && stepConfig.position !== "center" ? stepConfig.position : "right";
    setPlacement(
      placeCoachmark({ x: hole.x, y: hole.y, width: hole.width, height: hole.height }, size, vw, vh, preferred),
    );
  }, [hole, centered, stepConfig, ready, currentStep]);

  // Keyboard: → or Enter for next, ← for back, Esc to skip.
  useEffect(() => {
    if (!isActive) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        skipTour();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        nextStep();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        previousStep();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isActive, skipTour, nextStep, previousStep]);

  // The page behind stays put while the tour is open.
  useEffect(() => {
    if (!isActive) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isActive]);

  // Clicks on the dimmed page are swallowed: the tour ends only by Skip or Esc,
  // so a stray click doesn't lose someone's place.
  const swallow = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  if (!isActive || !tourConfig || !stepConfig || !ready) return null;

  const transition = reducedMotion ? "none" : "opacity 200ms ease-out";
  return createPortal(
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-labelledby="guided-tour-heading" aria-describedby="guided-tour-description">
      <svg className="absolute inset-0 h-full w-full" onClick={swallow} aria-hidden>
        <defs>
          <mask id="guided-tour-hole">
            <rect width="100%" height="100%" fill="white" />
            {hole ? (
              <rect
                x={hole.x}
                y={hole.y}
                width={hole.width}
                height={hole.height}
                rx={hole.borderRadius}
                fill="black"
                style={{ transition: reducedMotion ? "none" : "all 250ms ease-out" }}
              />
            ) : null}
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgba(2, 6, 23, 0.62)" mask="url(#guided-tour-hole)" />
      </svg>

      {hole ? <GuidedTourSpotlight position={hole} animate={!reducedMotion} /> : null}

      <div
        ref={cardRef}
        className="absolute"
        style={{
          left: placement?.left ?? -9999,
          top: placement?.top ?? -9999,
          opacity: placement ? 1 : 0,
          transition,
        }}
      >
        <GuidedTourContent
          key={`${tourConfig.tourId}-${currentStep}`}
          heading={stepConfig.heading}
          description={stepConfig.description}
          currentStep={currentStep}
          totalSteps={tourConfig.steps.length}
          onNext={nextStep}
          onSkip={skipTour}
        />
      </div>
    </div>,
    document.body,
  );
}
