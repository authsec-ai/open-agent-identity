import { useEffect, useRef } from "react";
import { Sparkles } from "lucide-react";

interface GuidedTourContentProps {
  heading: string;
  description: string;
  currentStep: number;
  totalSteps: number;
  onNext: () => void;
  onSkip: () => void;
}

/**
 * The coachmark card: a sparkle and a title, one or two sentences, then the
 * step count with Skip and Next, like the in-product tours people already know.
 */
export function GuidedTourContent({ heading, description, currentStep, totalSteps, onNext, onSkip }: GuidedTourContentProps) {
  const isLastStep = currentStep === totalSteps - 1;
  const nextRef = useRef<HTMLButtonElement>(null);

  // Keyboard users land on Next for every step.
  useEffect(() => {
    nextRef.current?.focus({ preventScroll: true });
  }, [currentStep]);

  return (
    <div className="w-[min(92vw,360px)] rounded-2xl border border-white/10 bg-[#2a2b2e] p-5 text-white shadow-[0_16px_48px_rgba(0,0,0,0.45)]">
      <h3 id="guided-tour-heading" className="flex items-center gap-2 text-[17px] leading-snug font-semibold">
        <Sparkles className="size-[18px] shrink-0 text-white" aria-hidden />
        {heading}
      </h3>
      <p id="guided-tour-description" className="mt-2 text-[14px] leading-6 text-white/75">
        {description}
      </p>
      <div className="mt-5 flex items-center justify-between gap-3">
        <span className="text-[13px] text-white/55" aria-live="polite">
          {currentStep + 1}/{totalSteps}
        </span>
        <div className="flex items-center gap-2">
          {!isLastStep ? (
            <button
              type="button"
              onClick={onSkip}
              className="rounded-full px-3 py-1.5 text-[14px] text-white/80 transition-colors hover:bg-white/10 hover:text-white"
            >
              Skip
            </button>
          ) : null}
          <button
            ref={nextRef}
            type="button"
            onClick={onNext}
            className="rounded-full bg-[#1a8cff] px-5 py-1.5 text-[14px] font-semibold text-white shadow-[0_4px_14px_rgba(26,140,255,0.45)] transition-colors hover:bg-[#3399ff] focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:outline-none"
          >
            {isLastStep ? "Done" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
