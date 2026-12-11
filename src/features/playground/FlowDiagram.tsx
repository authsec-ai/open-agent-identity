import { useEffect, useRef } from "react";
import { Bot, Check, FileText, ShieldCheck, Sparkles, User, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { ACTORS, type Actor, type Beat } from "./storyEngine";

/**
 * A sequence diagram that fills in as a story plays: one column per actor,
 * one row per beat. A row is an arrow between two actors, or a note over one
 * (a check AuthSec makes, or something you did).
 */


const TONE_ARROW: Record<Beat["tone"], string> = {
  ok: "text-emerald-600",
  blocked: "text-destructive",
  info: "text-foreground/60",
  setup: "text-muted-foreground/50",
  you: "text-amber-600",
};
const TONE_TEXT: Record<Beat["tone"], string> = {
  ok: "text-emerald-700 dark:text-emerald-400",
  blocked: "text-destructive",
  info: "text-foreground",
  setup: "text-muted-foreground",
  you: "text-amber-700 dark:text-amber-400",
};
const TONE_NOTE: Record<Beat["tone"], string> = {
  ok: "border-emerald-600/40 bg-emerald-500/10",
  blocked: "border-destructive/40 bg-destructive/10",
  info: "border-border bg-muted",
  setup: "border-dashed border-border bg-background",
  you: "border-amber-600/40 bg-amber-500/10",
};

const ICONS: Record<Actor, React.ReactNode> = {
  person: <User className="size-4" />,
  model: <Sparkles className="size-4" />,
  agent: <Bot className="size-4" />,
  authsec: <ShieldCheck className="size-4" />,
  notes: <FileText className="size-4" />,
};

export function ActorHeader({ names, actors = ACTORS }: { names: Record<Actor, string>; actors?: Actor[] }) {
  return (
    <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${actors.length}, minmax(0, 1fr))` }}>
      {actors.map((a) => (
        <div key={a} className="flex flex-col items-center gap-1 rounded-md border bg-card px-1 py-1.5 text-center">
          <span className="flex size-7 items-center justify-center rounded-full bg-muted">{ICONS[a]}</span>
          <span className="text-xs font-medium leading-tight">{names[a]}</span>
        </div>
      ))}
    </div>
  );
}

export function FlowDiagram({
  beats,
  names,
  current,
  onSelect,
  actors = ACTORS,
}: {
  beats: Beat[];
  names: Record<Actor, string>;
  current?: number;
  onSelect?: (id: number) => void;
  actors?: Actor[];
}) {
  const step = 100 / actors.length;
  const COL = (a: Actor) => actors.indexOf(a);
  const CENTER = (i: number) => i * step + step / 2;
  const end = useRef<HTMLDivElement>(null);
  // Follow the newest arrow, but not on an empty diagram: opening the tour
  // shouldn't scroll the page.
  useEffect(() => {
    if (beats.length > 0) end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [beats.length]);

  return (
    <div className="flex min-h-0 flex-col gap-2">
      <ActorHeader names={names} actors={actors} />
      <div className="relative max-h-[460px] min-h-[200px] overflow-y-auto rounded-md border bg-background/50 py-2">
        {/* lifelines */}
        <div className="pointer-events-none absolute inset-0">
          {actors.map((a, i) => (
            <div key={a} className="absolute bottom-0 top-0 border-l border-dashed border-border" style={{ left: `${CENTER(i)}%` }} />
          ))}
        </div>
        {beats.length === 0 && (
          <p className="relative px-4 py-16 text-center text-sm text-muted-foreground">Pick a story and press Play.</p>
        )}
        {beats.map((b) => {
          const a = COL(b.from);
          const z = COL(b.to);
          const active = b.id === current;
          const icon =
            b.tone === "ok" ? <Check className="size-3" /> : b.tone === "blocked" ? <X className="size-3" /> : null;
          if (a === z) {
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => onSelect?.(b.id)}
                className="relative block h-11 w-full animate-in fade-in slide-in-from-top-1 duration-300"
              >
                <span
                  className={cn(
                    "absolute top-1/2 flex max-w-[46%] -translate-x-1/2 -translate-y-1/2 items-center gap-1 truncate rounded-md border px-2 py-1 text-[11px] font-medium",
                    TONE_NOTE[b.tone],
                    TONE_TEXT[b.tone],
                    active && "ring-2 ring-primary/50",
                  )}
                  style={{ left: `${CENTER(a)}%` }}
                  title={b.label}
                >
                  {icon}
                  <span className="truncate">{b.label}</span>
                </span>
              </button>
            );
          }
          const left = CENTER(Math.min(a, z));
          const width = Math.abs(z - a) * step;
          const rightward = z > a;
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => onSelect?.(b.id)}
              className="relative block h-11 w-full animate-in fade-in slide-in-from-top-1 duration-300"
            >
              <span className="absolute top-1/2" style={{ left: `${left}%`, width: `${width}%` }}>
                <span
                  className={cn(
                    "absolute -top-[18px] left-1/2 flex w-max max-w-[min(260px,48vw)] -translate-x-1/2 items-center justify-center gap-1 whitespace-nowrap rounded bg-background/90 px-1 text-[11px] font-medium",
                    TONE_TEXT[b.tone],
                  )}
                  title={b.label}
                >
                  {icon}
                  <span className={cn("truncate rounded px-1", active && "bg-primary/10")}>{b.label}</span>
                </span>
                <span className={cn("relative block", TONE_ARROW[b.tone])}>
                  <span className="block h-0.5 w-full bg-current" />
                  <svg
                    viewBox="0 0 8 10"
                    className={cn("absolute top-1/2 h-2.5 w-2 -translate-y-1/2 fill-current", rightward ? "right-0" : "left-0 rotate-180")}
                  >
                    <path d="M0 0 L8 5 L0 10 Z" />
                  </svg>
                </span>
              </span>
            </button>
          );
        })}
        <div ref={end} />
      </div>
    </div>
  );
}
