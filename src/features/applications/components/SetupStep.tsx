import type { ReactNode } from "react";
import { ArrowRight, Check, ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * - active: the step to do now
 * - done:   finished (seen by AuthSec, or ticked by the person)
 * - todo:   a later step
 */
export type SetupStepState = "active" | "done" | "todo";

/**
 * One step of Setup as an accordion row. The whole header opens and closes it;
 * closed, it shows what the step asks for (or, once done, what was done).
 */
export function SetupStep({
  id,
  number,
  title,
  state,
  open,
  onToggle,
  hint,
  summary,
  nextLabel,
  onNext,
  children,
}: {
  /** Anchor for fix links that point here. */
  id: string;
  number: number;
  title: string;
  state: SetupStepState;
  open: boolean;
  onToggle: () => void;
  /** Closed and not done: what the step asks for. */
  hint?: ReactNode;
  /** Closed and done: what was done. */
  summary?: ReactNode;
  /** The button at the end of an open step, such as "Done, next step". */
  nextLabel?: string;
  onNext?: () => void;
  children: ReactNode;
}) {
  const done = state === "done";
  const active = state === "active";
  const titleId = `${id}-title`;
  const bodyId = `${id}-body`;
  const line = done ? summary : hint;

  return (
    <section
      id={id}
      aria-labelledby={titleId}
      className={cn(
        "scroll-mt-20 rounded-xl border bg-white transition-shadow",
        open ? "border-slate-300 shadow-[0_2px_8px_rgba(15,23,42,0.06)]" : "border-slate-200",
        active && open && "ring-1 ring-blue-600/15",
      )}
    >
      <h3 className="m-0">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={bodyId}
          className="flex w-full items-center gap-3.5 rounded-xl px-5 py-4 text-left hover:bg-slate-50/70 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-600"
        >
          <span
            className={cn(
              "inline-flex size-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold",
              done && "bg-emerald-600 text-white",
              active && "bg-blue-600 text-white",
              state === "todo" && "border border-slate-300 bg-white text-slate-500",
            )}
          >
            {done ? <Check className="size-3.5" strokeWidth={3} aria-hidden /> : number}
          </span>
          <span className="min-w-0 flex-1">
            <span id={titleId} className="block text-[14px] font-semibold [overflow-wrap:anywhere] text-slate-950">
              {title}
            </span>
            {!open && line ? <span className="mt-0.5 block truncate text-[13px] font-normal text-slate-500">{line}</span> : null}
          </span>
          {done ? (
            <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">Done</span>
          ) : active ? (
            <span className="shrink-0 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">Do this now</span>
          ) : null}
          <ChevronDown className={cn("size-4 shrink-0 text-slate-400 transition-transform", open && "rotate-180")} aria-hidden />
        </button>
      </h3>

      {open ? (
        <div id={bodyId} className="space-y-4 border-t border-slate-100 px-5 pt-4 pb-5 sm:pl-[66px]">
          {children}
          {nextLabel && onNext ? (
            <div className="flex justify-end pt-1">
              <Button size="sm" onClick={onNext}>
                {nextLabel}
                <ArrowRight className="size-3.5" aria-hidden />
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

export default SetupStep;
