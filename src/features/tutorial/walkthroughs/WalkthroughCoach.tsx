import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { CheckCircle2, ChevronLeft, ChevronRight, GripVertical, Loader2, Pause, Play, RotateCcw, Sparkles, X } from "lucide-react";
import { useAppDispatch } from "@/app/hooks";
import { cn } from "@/lib/utils";
import { useTutorialMode } from "@/hooks/useTutorialMode";
import { demoVersion, getDemoDb, notifyDemoChange, subscribeDemo } from "../demo/state";
import { refreshDemoQueries } from "../refresh";
import { realTourVersion, subscribeRealTour } from "../sample-app/realTour";
import { APP_TAB, APP_TAB_PAGE, isAppTabRoute, routeOf, useWalkState, walk } from "./model";
import { WALKTHROUGHS } from "./scenarios";
import { startWalkthrough } from "./start";

const PAD = 4;
const RADIUS = 8;

const sameRect = (a: DOMRect | null, b: DOMRect | null) =>
  a === b || (!!a && !!b && a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height);

/** On screen and with a size, so it is worth cutting a hole for. */
const visible = (r: DOMRect) =>
  r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth;

/** A rounded-rect subpath, padded around `r`, for the dimmer's evenodd cut-outs. */
function holePath(r: DOMRect) {
  const x = r.left - PAD;
  const y = r.top - PAD;
  const w = r.width + PAD * 2;
  const h = r.height + PAD * 2;
  const k = Math.min(RADIUS, w / 2, h / 2);
  return `M${x + k},${y}H${x + w - k}A${k},${k} 0 0 1 ${x + w},${y + k}V${y + h - k}A${k},${k} 0 0 1 ${x + w - k},${y + h}H${x + k}A${k},${k} 0 0 1 ${x},${y + h - k}V${y + k}A${k},${k} 0 0 1 ${x + k},${y}Z`;
}

const FILLET = 12;

/**
 * A tab sitting above its page, joined to it as one shape: the tab's cut-out
 * runs down into the page's, with curved inner corners where they meet, like
 * a folder tab. Null when `tab` isn't directly above `body`.
 */
function tabbedPath(tab: DOMRect, body: DOMRect): string | null {
  let tl = tab.left - PAD;
  let tr = tab.right + PAD;
  const tt = tab.top - PAD;
  const bl = body.left - PAD;
  const br = body.right + PAD;
  const bt = body.top - PAD;
  const bb = body.bottom + PAD;
  const k = RADIUS;
  if (tab.bottom > body.top || bt - tab.bottom > 80 || tl < bl || tr > br || bt - tt < k * 2) return null;

  // Room for the curve between the tab's side and the page's corner; too little and the sides just line up.
  const roomL = tl - (bl + k);
  const roomR = br - k - tr;
  if (roomL < 2) tl = bl;
  if (roomR < 2) tr = br;
  const fl = Math.min(FILLET, roomL, bt - tt - k);
  const fr = Math.min(FILLET, roomR, bt - tt - k);

  const p: string[] = [`M${tl + k},${tt}`, `H${tr - k}`, `A${k},${k} 0 0 1 ${tr},${tt + k}`];
  // Right side: down the tab, curving out onto the page's top edge (or straight down when they're flush).
  if (tr === br) p.push(`V${bb - k}`);
  else p.push(`V${bt - fr}`, `A${fr},${fr} 0 0 0 ${tr + fr},${bt}`, `H${br - k}`, `A${k},${k} 0 0 1 ${br},${bt + k}`, `V${bb - k}`);
  p.push(`A${k},${k} 0 0 1 ${br - k},${bb}`, `H${bl + k}`, `A${k},${k} 0 0 1 ${bl},${bb - k}`);
  if (tl === bl) p.push(`V${tt + k}`);
  else p.push(`V${bt + k}`, `A${k},${k} 0 0 1 ${bl + k},${bt}`, `H${tl - fl}`, `A${fl},${fl} 0 0 0 ${tl},${bt - fl}`, `V${tt + k}`);
  p.push(`A${k},${k} 0 0 1 ${tl + k},${tt}`, "Z");
  return p.join("");
}

/** `r` cut to just past the viewport, so a long page doesn't make a huge path. */
function clipToViewport(r: DOMRect) {
  const top = Math.max(r.top, -20);
  const bottom = Math.min(r.bottom, window.innerHeight + 20);
  return new DOMRect(r.left, top, r.width, Math.max(0, bottom - top));
}

/** The ring along an outline, with a soft glow kept outside it so it doesn't tint the highlighted content. */
function Ring({ d, id, w, h }: { d: string; id: string; w: number; h: number }) {
  return (
    <>
      <mask id={id}>
        <rect width={w} height={h} fill="white" />
        <path d={d} fill="black" />
      </mask>
      <path d={d} fill="none" strokeWidth={12} strokeOpacity={0.3} mask={`url(#${id})`} style={{ stroke: "var(--color-primary)" }} />
      <path d={d} fill="none" strokeWidth={2} strokeLinejoin="round" style={{ stroke: "var(--color-primary)" }} />
    </>
  );
}

const readRect = (find: () => Element | null) => {
  const r = find()?.getBoundingClientRect();
  return r && r.width > 0 && r.height > 0 ? r : null;
};

/**
 * Follows the step's target around the page, dims everything else and rings it.
 * On an application tab, the selected tab and the whole page under it are lit
 * as one folder-tab shape instead, scrolled so the tab and the top of the page
 * are both in view.
 */
function Highlight({
  find,
  onAppTab,
  stepKey,
  onRect,
}: {
  find: () => Element | null;
  onAppTab: boolean;
  stepKey: string;
  onRect: (r: DOMRect | null) => void;
}) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [tab, setTab] = useState<DOMRect | null>(null);
  const [page, setPage] = useState<DOMRect | null>(null);
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => onRect(rect), [rect, onRect]);
  useEffect(() => {
    let scrolled = false;
    let frame = 0;
    const tick = () => {
      const el = find();
      if (el) {
        // On an application tab, bring the page's top into view rather than the target, so the tab bar above it shows too.
        const scrollTo = (onAppTab ? APP_TAB_PAGE() : null) ?? el;
        if (!scrolled) {
          // Near the top, below the header, so the coach card in a lower corner stays clear of it.
          (scrollTo as HTMLElement).style.scrollMarginTop = "140px";
          scrollTo.scrollIntoView({ block: "start", behavior: "smooth" });
          scrolled = true;
        }
        const r = el.getBoundingClientRect();
        setRect((prev) => (sameRect(prev, r) ? prev : r));
      } else {
        setRect(null);
      }
      const t = onAppTab ? readRect(APP_TAB) : null;
      const p = onAppTab ? readRect(APP_TAB_PAGE) : null;
      setTab((prev) => (sameRect(prev, t) ? prev : t));
      setPage((prev) => (sameRect(prev, p) ? prev : p));
      setViewport((prev) => (prev.w === window.innerWidth && prev.h === window.innerHeight ? prev : { w: window.innerWidth, h: window.innerHeight }));
      frame = window.setTimeout(tick, 250);
    };
    tick();
    return () => window.clearTimeout(frame);
  }, [find, onAppTab, stepKey]);

  if (!rect || rect.width === 0) return null;
  const { w, h } = viewport;
  const shownTab = tab && visible(tab) ? tab : null;
  let shownPage = page && visible(page) ? clipToViewport(page) : null;
  // The tab bar is sticky: once the page scrolls up under it, outline only the part still showing below the bar.
  const belowBar = shownTab ? shownTab.bottom + 12 : -Infinity;
  if (shownPage && shownPage.top < belowBar) {
    shownPage = shownPage.bottom > belowBar ? new DOMRect(shownPage.left, belowBar, shownPage.width, shownPage.bottom - belowBar) : null;
  }
  const outline = shownPage ? ((shownTab && tabbedPath(shownTab, shownPage)) ?? holePath(shownPage)) : holePath(rect);
  return (
    // One dimmer with the highlighted area cut out, and a ring drawn along the same outline.
    <svg aria-hidden className="pointer-events-none fixed inset-0 z-[35]" width={w} height={h}>
      <path fillRule="evenodd" fill="rgb(15 23 42 / 0.55)" d={`M0,0H${w}V${h}H0Z${outline}`} />
      <Ring d={outline} id="walk-highlight-outline" w={w} h={h} />
    </svg>
  );
}

const CARD_W = 400;
type Corner = "bottom-right" | "top-right" | "bottom-left";
const CORNER_CLASS: Record<Corner, string> = {
  "bottom-right": "right-6 bottom-6",
  "top-right": "right-6 top-28",
  "bottom-left": "left-6 bottom-6 md:left-[calc(var(--sidebar-width,16rem)+1.5rem)]",
};

/** The first corner whose card area doesn't cover the highlighted element. */
function pickCorner(target: DOMRect | null, cardHeight: number): Corner {
  if (!target) return "bottom-right";
  const CARD_H = cardHeight || 320;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const areas: Record<Corner, { left: number; top: number; right: number; bottom: number }> = {
    "bottom-right": { left: w - CARD_W - 24, top: h - CARD_H - 24, right: w, bottom: h },
    "top-right": { left: w - CARD_W - 24, top: 112, right: w, bottom: 112 + CARD_H },
    "bottom-left": { left: 0, top: h - CARD_H - 24, right: CARD_W + 300, bottom: h },
  };
  const overlaps = (a: (typeof areas)[Corner]) =>
    target.left < a.right && target.right > a.left && target.top < a.bottom && target.bottom > a.top;
  return (Object.keys(areas) as Corner[]).find((c) => !overlaps(areas[c])) ?? "bottom-right";
}

const EDGE = 8;

/**
 * Lets the person drag the coach card by its header to anywhere on screen.
 * Once moved it stays put across steps (kept inside the viewport); double-click
 * the header to hand placement back to the automatic corner.
 */
function useDraggableCard() {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const clamp = useCallback((x: number, y: number) => {
    const w = ref.current?.offsetWidth ?? CARD_W;
    const h = ref.current?.offsetHeight ?? 320;
    return {
      x: Math.min(Math.max(EDGE, x), Math.max(EDGE, window.innerWidth - w - EDGE)),
      y: Math.min(Math.max(EDGE, y), Math.max(EDGE, window.innerHeight - h - EDGE)),
    };
  }, []);

  const reclamp = useCallback(() => setPos((p) => (p ? clamp(p.x, p.y) : p)), [clamp]);

  useEffect(() => {
    window.addEventListener("resize", reclamp);
    return () => window.removeEventListener("resize", reclamp);
  }, [reclamp]);

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    const card = ref.current;
    if (!card) return;
    e.preventDefault();
    const r = card.getBoundingClientRect();
    const dx = e.clientX - r.left;
    const dy = e.clientY - r.top;
    setDragging(true);
    const move = (ev: PointerEvent) => setPos(clamp(ev.clientX - dx, ev.clientY - dy));
    const up = () => {
      setDragging(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const handleProps = {
    onPointerDown,
    onDoubleClick: (e: ReactMouseEvent<HTMLElement>) => {
      if (!(e.target as HTMLElement).closest("button")) setPos(null);
    },
    title: "Drag to move · double-click to snap back",
    className: cn("touch-none select-none", dragging ? "cursor-grabbing" : "cursor-grab"),
  };

  return { ref, pos, dragging, reclamp, handleProps };
}

export function WalkthroughCoach() {
  const tutorial = useTutorialMode();
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
  const [cardHeight, setCardHeight] = useState(0);
  const drag = useDraggableCard();
  const { reclamp } = drag;
  // A taller step can push a moved card past the bottom edge; pull it back in.
  useEffect(() => reclamp(), [cardHeight, reclamp]);
  const s = useWalkState();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const dispatch = useAppDispatch();
  useSyncExternalStore(subscribeDemo, demoVersion);
  // A real tour's tasks read the live run, so the card follows it too.
  useSyncExternalStore(subscribeRealTour, realTourVersion);

  const wt = WALKTHROUGHS.find((w) => w.id === s.activeId);
  const step = wt && !s.finished ? wt.steps[s.step] : undefined;
  const stepKey = wt && step ? `${wt.id}:${step.id}` : "";
  const route = step ? routeOf(step) : undefined;
  // Demo tours run in Tutorial mode; a real tour runs only outside it.
  const shown = !!wt && (wt.real ? !tutorial : tutorial);

  useEffect(() => {
    if (!shown || !step || s.paused || s.routedFor === stepKey) return;
    walk.markRouted(stepKey);
    if (route && pathname !== route) navigate(route);
  }, [shown, step, route, stepKey, s.paused, s.routedFor, pathname, navigate]);

  if (!shown || !wt) return null;

  if (s.paused) {
    return (
      <div className="fixed right-6 bottom-6 z-[45] flex items-center gap-2 rounded-full border border-(--color-border-subtle) bg-(color:--color-surface-raised) py-1.5 pr-1.5 pl-4 text-[13px] text-(color:--color-text) shadow-(--shadow-md)">
        <span className="font-medium">{wt.title}</span>
        <span className="text-(--color-text-muted)">paused at step {s.step + 1}</span>
        <button type="button" onClick={walk.resume} className="flex items-center gap-1 rounded-full bg-(--color-primary) px-3 py-1 font-medium text-white transition-colors hover:bg-(--color-primary-strong)">
          <Play className="size-3.5" /> Resume
        </button>
        <button type="button" onClick={walk.exit} aria-label="End walkthrough" className="grid size-7 place-items-center rounded-full text-(--color-text-muted) hover:bg-(--color-hover)">
          <X className="size-4" />
        </button>
      </div>
    );
  }

  const card = cn(
    "fixed z-[45] w-[min(92vw,380px)] rounded-xl border border-(--color-border-subtle) bg-(color:--color-surface-raised) p-4 text-(color:--color-text) shadow-(--shadow-lg)",
    !drag.dragging && "transition-[top,bottom,left,right] duration-300",
  );
  // Once dragged, the card sits where it was dropped instead of in an automatic corner.
  const placement = (corner: Corner) =>
    drag.pos
      ? { className: card, style: { left: drag.pos.x, top: drag.pos.y } }
      : { className: cn(card, CORNER_CLASS[corner]), style: undefined };

  if (s.finished) {
    const p = placement("bottom-right");
    return (
      <div role="dialog" aria-label={`${wt.title} complete`} ref={drag.ref} className={p.className} style={p.style}>
        <div {...drag.handleProps} className={cn("flex items-center gap-2 text-(--color-success)", drag.handleProps.className)}>
          <Sparkles className="size-4" />
          <span className="text-[12px] font-semibold uppercase tracking-wide">Walkthrough complete</span>
        </div>
        <h3 className="mt-2 text-[15px] font-semibold">{wt.title}</h3>
        <p className="mt-1.5 text-[13px] leading-5 text-(--color-text-muted)">{wt.value}</p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => startWalkthrough(wt.id, dispatch)} className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium hover:bg-(--color-hover)">
            <RotateCcw className="size-3.5" /> Restart
          </button>
          <button type="button" onClick={walk.exit} className="rounded-md bg-(--color-primary) px-3 py-1.5 text-[13px] font-medium text-white hover:bg-(--color-primary-strong)">
            Done
          </button>
        </div>
      </div>
    );
  }

  if (!step) return null;
  const db = getDemoDb();
  const taskDone = step.task ? step.task.done(db) : true;
  const last = s.step === wt.steps.length - 1;
  const onWrongPage = route && pathname !== route;
  const note = step.note?.() ?? null;

  const doItForMe = () => {
    step.task?.doItForMe?.(db, dispatch);
    notifyDemoChange();
    refreshDemoQueries(dispatch);
  };

  const placed = placement(pickCorner(step.target ? targetRect : null, cardHeight));

  return (
    <>
      {step.target ? <Highlight find={step.target} onAppTab={isAppTabRoute(route)} stepKey={stepKey} onRect={setTargetRect} /> : null}
      {/* With nothing to frame (or the target not on screen yet), dim the whole page so the coach card stays readable. */}
      {!step.target || !targetRect ? (
        <div aria-hidden className="pointer-events-none fixed inset-0 z-[35] bg-[rgb(15_23_42/0.55)] transition-opacity duration-300" />
      ) : null}
      <div
        role="dialog"
        aria-label={`${wt.title}, step ${s.step + 1} of ${wt.steps.length}`}
        ref={(el) => {
          drag.ref.current = el;
          const h = el?.offsetHeight ?? 0;
          if (h && h !== cardHeight) setCardHeight(h);
        }}
        className={placed.className}
        style={placed.style}
      >
        <div {...drag.handleProps} className={cn("flex items-center justify-between gap-2", drag.handleProps.className)}>
          <span className="flex min-w-0 items-center gap-1.5">
            <GripVertical aria-hidden className="size-3.5 shrink-0 text-(--color-text-subtle)" />
            <span className="truncate text-[11px] font-semibold uppercase tracking-wide text-(--color-primary)">{wt.title}</span>
          </span>
          <div className="flex items-center gap-0.5">
            <button type="button" onClick={walk.pause} aria-label="Pause walkthrough" title="Pause" className="grid size-7 place-items-center rounded-md text-(--color-text-muted) hover:bg-(--color-hover)">
              <Pause className="size-3.5" />
            </button>
            <button type="button" onClick={() => startWalkthrough(wt.id, dispatch)} aria-label="Restart walkthrough" title="Restart" className="grid size-7 place-items-center rounded-md text-(--color-text-muted) hover:bg-(--color-hover)">
              <RotateCcw className="size-3.5" />
            </button>
            <button type="button" onClick={walk.exit} aria-label="End walkthrough" title="End" className="grid size-7 place-items-center rounded-md text-(--color-text-muted) hover:bg-(--color-hover)">
              <X className="size-4" />
            </button>
          </div>
        </div>

        <div className="mt-2 flex gap-1" aria-hidden>
          {wt.steps.map((st, i) => (
            <span key={st.id} className={cn("h-1 flex-1 rounded-full transition-colors duration-300", i <= s.step ? "bg-(--color-primary)" : "bg-(--color-border-subtle)")} />
          ))}
        </div>

        <h3 className="mt-3 text-[15px] font-semibold">{step.title}</h3>
        <p className="mt-1.5 text-[13px] leading-5 text-(--color-text-muted)">{step.body}</p>
        {note ? (
          <p
            className={cn(
              "mt-2 rounded-md px-2.5 py-1.5 text-[12px] leading-[18px]",
              note.tone === "error" ? "bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-200" : "bg-(--color-primary-soft) text-(--color-primary-text)",
            )}
          >
            {note.text}
          </p>
        ) : null}

        {step.task ? (
          <div className={cn("mt-3 rounded-lg border p-3 text-[13px] leading-5 transition-colors duration-300", taskDone ? "border-(--color-success)/40 bg-(--color-success)/10" : "border-(--color-primary-soft-strong) bg-(--color-primary-soft)")}>
            {taskDone ? (
              <div className="flex gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-(--color-success)" />
                <p>{step.task.outcome}</p>
              </div>
            ) : (
              <>
                <div className="flex gap-2">
                  <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-(--color-primary)" />
                  <p>
                    <span className="font-semibold">Your turn: </span>
                    {step.task.hint}
                  </p>
                </div>
                <div className="mt-2 flex flex-wrap gap-2 pl-6">
                  {onWrongPage ? (
                    <button type="button" onClick={() => navigate(route!)} className="text-[12px] font-medium text-(--color-primary) hover:underline">
                      Take me there
                    </button>
                  ) : null}
                  {step.task.doItForMe ? (
                    <button type="button" onClick={doItForMe} className="text-[12px] font-medium text-(--color-primary) hover:underline">
                      Do it for me
                    </button>
                  ) : null}
                </div>
              </>
            )}
          </div>
        ) : onWrongPage ? (
          <button type="button" onClick={() => navigate(route!)} className="mt-2 text-[12px] font-medium text-(--color-primary) hover:underline">
            Take me back to this step's page
          </button>
        ) : null}

        <div className="mt-4 flex items-center justify-between">
          <span className="text-[12px] text-(--color-text-subtle)">
            Step {s.step + 1} of {wt.steps.length}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={s.step === 0}
              onClick={() => walk.goTo(s.step - 1)}
              className="flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors hover:bg-(--color-hover) disabled:opacity-40"
            >
              <ChevronLeft className="size-3.5" /> Back
            </button>
            <button
              type="button"
              onClick={() => (last ? walk.finish() : walk.goTo(s.step + 1))}
              className={cn(
                "flex items-center gap-1 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors",
                taskDone ? "bg-(--color-primary) text-white hover:bg-(--color-primary-strong)" : "text-(--color-text-muted) hover:bg-(--color-hover)",
              )}
            >
              {taskDone ? (last ? "Finish" : "Next") : "Skip step"}
              {!last ? <ChevronRight className="size-3.5" /> : null}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
