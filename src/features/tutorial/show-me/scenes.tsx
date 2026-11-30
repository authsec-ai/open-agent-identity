import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  Clock,
  FileCode2,
  Files,
  Hourglass,
  KeyRound,
  Loader2,
  Lock,
  MessageSquare,
  Search,
  ShieldCheck,
  UserRound,
  Wrench,
  type LucideIcon,
} from "lucide-react";

import { HighlightedCode } from "@/components/ui/code-block";
import { cn } from "@/lib/utils";

import { useReducedMotion } from "./motion";

import {
  appName,
  customDuration,
  GRANT_DURATIONS,
  projectName,
  resourceUri,
  SAMPLE_PERSON,
  scopeList,
  type CustomUnit,
  type DemoFile,
  type GrantDuration,
  type ShowMeContext,
  type TermLine,
  type Tone,
} from "./demoRun";

// ── Timing helpers ────────────────────────────────────────────────────────────

/**
 * Counts from 0 to `total`, one step every `everyMs`, and calls `onDone` once at
 * the end. With reduced motion it jumps straight to the end.
 */
function useTicker(total: number, everyMs: number, onDone?: () => void): number {
  const reduced = useReducedMotion();
  const [n, setN] = useState(reduced ? total : 0);
  const done = useRef(false);
  const doneCb = useRef(onDone);
  doneCb.current = onDone;

  useEffect(() => {
    if (reduced) {
      setN(total);
      return;
    }
    const id = window.setInterval(() => setN((v) => (v >= total ? v : v + 1)), everyMs);
    return () => window.clearInterval(id);
  }, [total, everyMs, reduced]);

  useEffect(() => {
    if (n >= total && !done.current) {
      done.current = true;
      doneCb.current?.();
    }
  }, [n, total]);

  return Math.min(n, total);
}

/** Keeps a scrolling box pinned to its bottom while content streams in. */
function useStickToBottom<T extends HTMLElement>(dep: unknown) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [dep]);
  return ref;
}

/** Calls `onDone` after `ms` (or at once with reduced motion). */
function useDoneAfter(ms: number, onDone?: () => void) {
  const reduced = useReducedMotion();
  const cb = useRef(onDone);
  cb.current = onDone;
  useEffect(() => {
    const id = window.setTimeout(() => cb.current?.(), reduced ? 0 : ms);
    return () => window.clearTimeout(id);
  }, [ms, reduced]);
}

export interface SceneProps {
  ctx: ShowMeContext;
  /** Called once the scene has finished playing; autoplay moves on after it. */
  onDone?: () => void;
}

// ── Editor ────────────────────────────────────────────────────────────────────

const EDITOR_BG = "#1e1f22";
const STATUS_LANGUAGE: Record<string, string> = {
  python: "Python 3.12",
  dotenv: "Properties",
  json: "JSON",
  yaml: "YAML",
  text: "Plain Text",
};

/** A VS Code-style window with a file explorer, open tabs and an optional bottom panel. */
function EditorFrame({
  ctx,
  files,
  active,
  onOpen,
  children,
  panel,
  panelTitle = "Terminal",
  sidebar,
}: {
  ctx: ShowMeContext;
  files: DemoFile[];
  active: string;
  onOpen?: (name: string) => void;
  children: ReactNode;
  panel?: ReactNode;
  panelTitle?: string;
  /** Replaces the explorer (the client demo shows a chat there instead). */
  sidebar?: ReactNode;
}) {
  const activeFile = files.find((f) => f.name === active) ?? files[0] ?? { name: "", language: "text", code: "" };
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-[#2b2d31] shadow-lg" style={{ background: EDITOR_BG }}>
      <div className="flex h-8 shrink-0 items-center gap-2 border-b border-[#2b2d31] bg-[#18191c] px-3">
        <span className="size-3 rounded-full bg-[#ff5f57]" />
        <span className="size-3 rounded-full bg-[#febc2e]" />
        <span className="size-3 rounded-full bg-[#28c840]" />
        <span className="flex-1 truncate text-center text-[12px] text-[#9aa0a6]">{projectName(ctx)} — Visual Studio Code</span>
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="flex w-10 shrink-0 flex-col items-center gap-4 border-r border-[#2b2d31] bg-[#18191c] pt-3 text-[#80868b]">
          <Files className={cn("size-4", sidebar ? "" : "text-[#e8eaed]")} />
          <Search className="size-4" />
          {sidebar ? <MessageSquare className="size-4 text-[#e8eaed]" /> : null}
        </div>
        {sidebar ?? (
          <div className="hidden w-48 shrink-0 border-r border-[#2b2d31] bg-[#1a1b1e] py-2 md:block">
            <p className="px-3 pb-1.5 text-[10px] font-semibold tracking-wider text-[#80868b] uppercase">Explorer</p>
            <p className="px-3 py-0.5 text-[12px] font-semibold text-[#c5c5c5]">▾ {projectName(ctx)}</p>
            {files.map((f) => (
              <button
                key={f.name}
                type="button"
                onClick={() => onOpen?.(f.name)}
                className={cn(
                  "flex w-full items-center gap-1.5 truncate py-0.5 pr-2 pl-6 text-left text-[12px]",
                  f.name === activeFile.name ? "bg-[#37373d] text-white" : "text-[#c5c5c5] hover:bg-[#2a2d2e]",
                )}
              >
                <FileCode2 className="size-3.5 shrink-0 text-[#8ab4f8]" />
                <span className="truncate">{f.name}</span>
              </button>
            ))}
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-8 shrink-0 items-end overflow-x-auto border-b border-[#2b2d31] bg-[#18191c]">
            {files.map((f) => (
              <button
                key={f.name}
                type="button"
                onClick={() => onOpen?.(f.name)}
                className={cn(
                  "flex h-full shrink-0 items-center gap-1.5 border-t-2 px-3 text-[12px]",
                  f.name === activeFile.name ? "border-[#8ab4f8] bg-[#1e1f22] text-white" : "border-transparent text-[#9aa0a6] hover:text-white",
                )}
              >
                <FileCode2 className="size-3.5 text-[#8ab4f8]" />
                {f.name.split("/").pop()}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-auto px-4 py-3">{children}</div>
          {panel ? (
            <div className="h-[46%] shrink-0 border-t border-[#2b2d31] bg-[#181818]">
              <div className="flex h-7 items-center gap-4 border-b border-[#2b2d31] px-3 text-[11px] tracking-wide uppercase">
                <span className="border-b border-[#e8eaed] pb-1 text-[#e8eaed]">{panelTitle}</span>
                <span className="pb-1 text-[#80868b]">Problems</span>
              </div>
              <div className="h-[calc(100%-28px)]">{panel}</div>
            </div>
          ) : null}
        </div>
      </div>
      <div className="flex h-6 shrink-0 items-center justify-between bg-[#1a73e8] px-3 text-[11px] text-white">
        <span>main</span>
        <span>{STATUS_LANGUAGE[activeFile.language] ?? activeFile.language} · UTF-8 · LF</span>
      </div>
    </div>
  );
}

/** Scene: a project file (the first, unless named) is typed in, as if pasted from the console. */
export function EditorScene({ ctx, onDone, typeFile }: SceneProps & { typeFile?: string }) {
  const files = ctx.files;
  const typedFile = files.find((f) => f.name === typeFile) ?? files[0];
  const [active, setActive] = useState(typedFile.name);
  const total = typedFile.code.length;
  const chunk = Math.max(6, Math.ceil(total / 110));
  const steps = Math.ceil(total / chunk);
  const typed = useTicker(steps, 24);
  // Leave the finished file on screen long enough to read, however short it is.
  useDoneAfter(Math.max(steps * 24 + 1800, 3500), onDone);
  const typing = typed < steps;
  const current = files.find((f) => f.name === active) ?? typedFile;
  const code = current.name === typedFile.name ? typedFile.code.slice(0, typed * chunk) + (typing ? "▍" : "") : current.code;
  const scroll = useStickToBottom<HTMLDivElement>(current.name === typedFile.name ? typed : current.name);

  return (
    <EditorFrame ctx={ctx} files={files} active={current.name} onOpen={setActive}>
      <div ref={scroll} className="h-full overflow-auto">
        <HighlightedCode code={code} language={current.language} dark lineNumbers fontSize={12.5} />
      </div>
    </EditorFrame>
  );
}

// ── Terminal ──────────────────────────────────────────────────────────────────

const TONE: Record<Tone, string> = {
  cmd: "text-[#e8eaed]",
  info: "text-[#8ab4f8]",
  ok: "text-[#5cd98a]",
  wait: "text-[#f5b942]",
  warn: "text-[#f28b82]",
  dim: "text-[#9aa0a6]",
};

function Terminal({ lines, count }: { lines: TermLine[]; count: number }) {
  const scroll = useStickToBottom<HTMLDivElement>(count);
  const shown = lines.slice(0, count);
  const running = count < lines.length;
  return (
    <div ref={scroll} className="h-full overflow-auto px-3 py-2">
      <div role="log" aria-live="polite" className="font-mono text-[12.5px] leading-[1.75] break-words whitespace-pre-wrap">
        {shown.map((l, i) => {
          const spinning = running && i === shown.length - 1 && l.tone === "wait";
          return (
            <div key={i} className={cn("flex items-start gap-1.5", TONE[l.tone])}>
              {l.tone === "cmd" ? <span className="text-[#5cd98a]">➜</span> : null}
              {spinning ? <Loader2 className="mt-1 size-3 shrink-0 animate-spin" aria-hidden /> : null}
              <span>{l.text}</span>
            </div>
          );
        })}
        {running ? <span className="animate-pulse text-[#e8eaed]">▍</span> : null}
      </div>
    </div>
  );
}

/** Scene: the code runs and the terminal (or the editor's MCP output) tells the story. */
export function RunScene({
  ctx,
  lines,
  panelTitle,
  onDone,
  emptyProject,
}: SceneProps & { lines: TermLine[]; panelTitle?: string; /** Nothing written yet (the install step). */ emptyProject?: boolean }) {
  const count = useTicker(lines.length, 750, onDone);
  const main = ctx.files[0];
  return (
    <EditorFrame ctx={ctx} files={emptyProject ? [] : ctx.files} active={main.name} panel={<Terminal lines={lines} count={count} />} panelTitle={panelTitle}>
      {emptyProject ? (
        <p className="pt-10 text-center text-[13px] text-[#80868b]">An empty folder. Install the SDK first.</p>
      ) : (
        <div className="opacity-60">
          <HighlightedCode code={main.code} language={main.language} dark lineNumbers fontSize={12.5} />
        </div>
      )}
    </EditorFrame>
  );
}

// ── Consent ───────────────────────────────────────────────────────────────────

/** The consent page's Custom row: a whole number and a unit, 5 minutes to 365 days. */
function CustomDuration({ selected, disabled, onDuration }: { selected: boolean; disabled: boolean; onDuration: (d: GrantDuration) => void }) {
  const [amount, setAmount] = useState("2");
  const [unit, setUnit] = useState<CustomUnit>("hours");
  const choose = (a: string, u: CustomUnit) => {
    const d = customDuration(Number(a), u);
    if (d) onDuration(d);
  };
  const valid = customDuration(Number(amount), unit) !== null;
  return (
    <div className={cn("col-span-2 flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-[13px]", selected ? "border-[#1a73e8] bg-[#e8f0fe]" : "border-[#d6dadf]")}>
      <button type="button" disabled={disabled} onClick={() => choose(amount, unit)} className={cn("font-medium", selected ? "text-[#174ea6]" : "")}>
        Custom:
      </button>
      <input
        type="number"
        min={1}
        step={1}
        value={amount}
        disabled={disabled}
        aria-label="Custom length"
        onChange={(e) => {
          setAmount(e.target.value);
          choose(e.target.value, unit);
        }}
        className={cn("w-20 rounded-md border bg-white px-2 py-1", valid ? "border-[#d6dadf]" : "border-[#c5221f]")}
      />
      <select
        value={unit}
        disabled={disabled}
        aria-label="Custom unit"
        onChange={(e) => {
          const u = e.target.value as CustomUnit;
          setUnit(u);
          choose(amount, u);
        }}
        className="rounded-md border border-[#d6dadf] bg-white px-2 py-1"
      >
        <option value="minutes">minutes</option>
        <option value="hours">hours</option>
        <option value="days">days</option>
      </select>
      {!valid ? <span className="text-[12px] text-[#c5221f]">5 minutes to 365 days</span> : null}
    </div>
  );
}

/** Scene: AuthSec's consent page, where the person picks how long the client may act for them. */
export function ConsentScene({
  ctx,
  duration,
  onDuration,
  onAllow,
  allowed,
  autoplay,
}: SceneProps & {
  duration: GrantDuration;
  onDuration: (d: GrantDuration) => void;
  onAllow: () => void;
  allowed: boolean;
  /** Autoplay: the person "clicks" Allow on their own after a short pause. */
  autoplay: boolean;
}) {
  const scopes = ctx.scopes.length ? ctx.scopes : ["customers:read", "customers:write"];
  const [hinting, setHinting] = useState(false);
  const allowCb = useRef(onAllow);
  allowCb.current = onAllow;

  useEffect(() => {
    if (!autoplay || allowed) return;
    const hint = window.setTimeout(() => setHinting(true), 1600);
    const click = window.setTimeout(() => allowCb.current(), 3200);
    return () => {
      window.clearTimeout(hint);
      window.clearTimeout(click);
    };
  }, [autoplay, allowed]);

  const title = ctx.kind === "client" ? `${ctx.name} wants to use ${appName(ctx)} for you` : `${ctx.name} wants to act for you on ${appName(ctx)}`;

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-(--color-border-subtle) bg-white shadow-lg">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-[#e3e6ea] bg-[#f1f3f4] px-3">
        <span className="size-3 rounded-full bg-[#ff5f57]" />
        <span className="size-3 rounded-full bg-[#febc2e]" />
        <span className="size-3 rounded-full bg-[#28c840]" />
        <span className="ml-2 flex min-w-0 flex-1 items-center gap-1.5 truncate rounded-full bg-white px-3 py-1 text-[12px] text-[#5f6368]">
          <Lock className="size-3 shrink-0" /> auth.northwind.example/authsec/hmgr/consent
        </span>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-[#f6f7f9] p-4 sm:p-6">
        <div className="w-full max-w-md rounded-2xl border border-[#e3e6ea] bg-white p-5 text-[#1c1e21] shadow-sm sm:p-6">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-[#1a73e8]">
            <ShieldCheck className="size-4" /> AuthSec
          </div>
          <h3 className="mt-3 text-[17px] leading-snug font-semibold">{title}</h3>
          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg bg-[#f6f7f9] px-3 py-2 text-[13px]">
            <UserRound className="size-4 text-[#5f6368]" />
            <span className="font-medium">{SAMPLE_PERSON.name}</span>
            <span className="text-[#5f6368]">{SAMPLE_PERSON.email}</span>
          </div>
          <p className="mt-4 text-[12px] font-semibold tracking-wide text-[#5f6368] uppercase">It will be able to</p>
          <ul className="mt-1.5 space-y-1">
            {scopes.map((s) => (
              <li key={s} className="flex items-center gap-2 text-[13px]">
                <Check className="size-3.5 text-[#1a7f43]" />
                <span className="font-mono text-[12.5px]">{s}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 flex items-center gap-1.5 text-[12px] font-semibold tracking-wide text-[#5f6368] uppercase">
            <Clock className="size-3.5" /> For how long
          </p>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            {GRANT_DURATIONS.map((d) => (
              <button
                key={d.id}
                type="button"
                disabled={allowed}
                onClick={() => onDuration(d)}
                className={cn(
                  "rounded-lg border px-3 py-2 text-left text-[13px] transition-colors",
                  d.id === duration.id ? "border-[#1a73e8] bg-[#e8f0fe] font-medium text-[#174ea6]" : "border-[#d6dadf] hover:bg-[#f6f7f9]",
                )}
              >
                {d.label}
              </button>
            ))}
            <CustomDuration selected={duration.id === "custom"} disabled={allowed} onDuration={onDuration} />
          </div>
          <div className="mt-5 flex items-center justify-end gap-2">
            {hinting && !allowed ? <span className="mr-auto text-[12px] text-[#5f6368]">{SAMPLE_PERSON.name.split(" ")[0]} clicks Allow…</span> : null}
            <button type="button" disabled={allowed} className="rounded-lg px-4 py-2 text-[13px] font-medium text-[#5f6368] hover:bg-[#f1f3f4]">
              Deny
            </button>
            <button
              type="button"
              onClick={onAllow}
              disabled={allowed}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg bg-[#1a73e8] px-4 py-2 text-[13px] font-medium text-white transition-all hover:bg-[#1967d2] disabled:bg-[#1a7f43]",
                hinting && !allowed && "ring-4 ring-[#1a73e8]/30",
              )}
            >
              {allowed ? <CheckCircle2 className="size-4" /> : null}
              {allowed ? "Allowed" : "Allow"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── What the token says ───────────────────────────────────────────────────────

function expiryText(d: GrantDuration): string {
  const at = new Date(Date.now() + d.ms);
  return `in ${d.label} (${at.toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" })})`;
}

/** Scene: the token the agent or client app now holds, read in plain words. */
export function TokenScene({ ctx, duration, onDone }: SceneProps & { duration: GrantDuration }) {
  const scopes = scopeList(ctx);
  const isClient = ctx.kind === "client";
  const claims: Array<[string, string, string]> = [
    ["sub", SAMPLE_PERSON.email, `Who the token is for: ${SAMPLE_PERSON.name}, not the ${isClient ? "app" : "agent"}`],
    isClient ? ["client_id", ctx.clientId, `The app holding it: ${ctx.name}`] : ["act.client_id", ctx.clientId, `Who is acting: ${ctx.name}`],
    ["aud", resourceUri(ctx), `Only ${appName(ctx)} accepts it`],
    ["scope", scopes, "The most it can do: what the person allowed, and no more"],
    ["access ends", expiryText(duration), "When the time the person allowed runs out"],
  ];
  const lines: TermLine[] = [
    { text: "✓ Consent given. Token received.", tone: "ok" },
    { text: `tools/call on ${appName(ctx)}  (as ${SAMPLE_PERSON.email} via ${ctx.name})`, tone: "info" },
    { text: `✓ 200 OK · allowed by ${scopes.split(" ")[0]}`, tone: "ok" },
  ];
  const count = useTicker(lines.length, 800);
  useDoneAfter(4200, onDone);
  return (
    <div className="grid h-full gap-4 overflow-auto md:grid-cols-[1.35fr_1fr] md:overflow-hidden">
      <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-(--color-border-subtle) bg-(--color-surface-raised)">
        <p className="flex items-center gap-2 border-b border-(--color-border-subtle) px-4 py-2.5 text-[13px] font-semibold text-(--color-text)">
          <KeyRound className="size-4 text-(--color-primary)" /> The token {ctx.name} now holds
        </p>
        <dl className="min-h-0 flex-1 divide-y divide-(--color-border-subtle) overflow-auto">
          {claims.map(([k, v, why]) => (
            <div key={k} className="grid grid-cols-[110px_1fr] gap-3 px-4 py-2.5">
              <dt className="font-mono text-[12px] text-(--color-text-muted)">{k}</dt>
              <dd className="min-w-0">
                <p className="truncate font-mono text-[12.5px] text-(--color-text)" title={v}>
                  {v}
                </p>
                <p className="text-[12px] text-(--color-text-muted)">{why}</p>
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="flex min-h-0 flex-col gap-3">
        <div className="rounded-xl border border-(--color-border-subtle) p-4">
          <p className="text-[13px] font-semibold text-(--color-text)">What this means</p>
          <ul className="mt-2 list-disc space-y-2 pl-4 text-[13px] leading-5 text-(--color-text-muted)">
            <li>
              {ctx.name} can never do more than {SAMPLE_PERSON.name} is allowed to do.
            </li>
            <li>
              After <span className="font-medium text-(--color-text)">{duration.label}</span> its access ends: AuthSec refuses to refresh the token, and{" "}
              {SAMPLE_PERSON.name} is asked again.
            </li>
            <li>{SAMPLE_PERSON.name} or an admin can end it sooner from Consent grants.</li>
          </ul>
        </div>
        <div className="min-h-[96px] flex-1 overflow-hidden rounded-xl bg-[#181818]">
          <Terminal lines={lines} count={count} />
        </div>
      </div>
    </div>
  );
}

// ── Client app: asking the assistant ──────────────────────────────────────────

/** Scene: the person asks their AI app something, and it calls the protected server's tool. */
export function ChatScene({ ctx, onDone }: SceneProps) {
  const firstScope = scopeList(ctx).split(" ")[0];
  const n = useTicker(4, 1100, onDone);
  const chat = (
    <div className="flex w-full max-w-[340px] shrink-0 flex-col border-r border-[#2b2d31] bg-[#1a1b1e] sm:w-80">
      <p className="flex items-center gap-1.5 border-b border-[#2b2d31] px-3 py-2 text-[11px] font-semibold tracking-wider text-[#80868b] uppercase">
        <MessageSquare className="size-3.5" /> Chat · Agent mode
      </p>
      <div role="log" aria-live="polite" className="min-h-0 flex-1 space-y-3 overflow-auto p-3 text-[12.5px] leading-5">
        {n >= 1 ? <div className="ml-6 rounded-lg bg-[#2b5797] px-3 py-2 text-white">What changed for our top customers this week?</div> : null}
        {n >= 2 ? (
          <div className="rounded-lg border border-[#2b2d31] bg-[#202124] px-3 py-2 text-[#c5c5c5]">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#8ab4f8]">
              <Wrench className="size-3.5" /> Ran a tool on {appName(ctx)}
            </p>
            <p className="mt-1 font-mono text-[11.5px]">tools/call · as {SAMPLE_PERSON.email}</p>
            <p className="font-mono text-[11.5px] text-[#5cd98a]">✓ allowed by {firstScope}</p>
          </div>
        ) : null}
        {n >= 3 ? (
          <div className="flex gap-2 text-[#e8eaed]">
            <Bot className="mt-0.5 size-4 shrink-0 text-[#8ab4f8]" />
            <p>Three accounts upgraded and one renewal is due Friday. (Sample answer, built from what the tool returned.)</p>
          </div>
        ) : null}
        {n >= 4 ? <p className="text-[11.5px] text-[#9aa0a6]">Every call carries {SAMPLE_PERSON.name}&apos;s token, limited to what they allowed.</p> : null}
      </div>
    </div>
  );
  return (
    <EditorFrame ctx={ctx} files={ctx.files} active={ctx.files[0].name} sidebar={chat}>
      <div className="opacity-60">
        <HighlightedCode code={ctx.files[0].code} language={ctx.files[0].language} dark lineNumbers fontSize={12.5} />
      </div>
    </EditorFrame>
  );
}

// ── How a machine call travels ────────────────────────────────────────────────

export interface FlowNode {
  icon: LucideIcon;
  title: string;
  sub: string;
}

export interface FlowHop {
  from: number;
  to: number;
  title: string;
  detail: string;
}

/** Scene: a call's journey, one hop at a time. */
export function FlowScene({ nodes, hops, onDone }: { nodes: FlowNode[]; hops: FlowHop[]; onDone?: () => void }) {
  const step = useTicker(hops.length, 1400, onDone);
  const active = Math.min(step, hops.length) - 1;
  const lit = (i: number) => active >= 0 && (hops[active].from === i || hops[active].to === i);
  return (
    <div className="flex h-full flex-col justify-center gap-6 overflow-auto rounded-xl border border-(--color-border-subtle) p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-center gap-2">
        {nodes.map((n, i) => (
          <div key={n.title + i} className="flex items-center gap-2">
            <div
              className={cn(
                "w-36 rounded-xl border px-3 py-3 text-center transition-all duration-300 sm:w-40",
                lit(i) ? "border-(--color-primary) bg-(--color-primary-soft) shadow-sm" : "border-(--color-border-subtle)",
              )}
            >
              <n.icon className={cn("mx-auto size-6", lit(i) ? "text-(--color-primary)" : "text-(--color-text-muted)")} />
              <p className="mt-2 truncate text-[13px] font-semibold text-(--color-text)" title={n.title}>
                {n.title}
              </p>
              <p className="text-[12px] text-(--color-text-muted)">{n.sub}</p>
            </div>
            {i < nodes.length - 1 ? <ArrowRight className="size-5 shrink-0 text-(--color-text-subtle)" /> : null}
          </div>
        ))}
      </div>
      <ol className="mx-auto grid w-full max-w-2xl gap-2">
        {hops.map((h, i) => (
          <li
            key={h.title}
            className={cn(
              "flex items-start gap-3 rounded-lg border px-4 py-2.5 transition-all duration-300",
              i === active ? "border-(--color-primary) bg-(--color-primary-soft)" : i < active ? "border-(--color-border-subtle) opacity-80" : "border-(--color-border-subtle) opacity-40",
            )}
          >
            <span
              className={cn(
                "grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold",
                i <= active ? "bg-(--color-primary) text-white" : "bg-(--color-surface-subtle) text-(--color-text-muted)",
              )}
            >
              {i < active ? <Check className="size-3.5" /> : i + 1}
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] font-medium text-(--color-text)">
                {nodes[h.from].title} → {nodes[h.to].title}: {h.title}
              </span>
              <span className="block font-mono text-[12px] break-words text-(--color-text-muted)">{h.detail}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

// ── Protecting an MCP server: map tools, then the three gates ──────────────────

export interface ServerTool {
  name: string;
  description: string;
  scope: string;
}

/** Scene: the server goes online, and its address has to match AuthSec's Resource URI and the .env. */
export function DeployScene({ ctx, onDone }: SceneProps) {
  const uri = resourceUri(ctx);
  const rows: Array<[string, string]> = [
    ["Deployed at", "Your platform, behind HTTPS (or a tunnel while testing)"],
    ["Resource URI in AuthSec", "Set on the Setup page's Deploy step"],
    ["AUTHSEC_RESOURCE_URI", "In the server's .env / secret manager"],
  ];
  const n = useTicker(rows.length + 1, 1100, onDone);
  return (
    <div className="flex h-full flex-col justify-center gap-4 overflow-auto rounded-xl border border-(--color-border-subtle) p-4 sm:p-6">
      <div>
        <p className="text-[15px] font-semibold text-(--color-text)">Put {appName(ctx)} online</p>
        <p className="mt-1 text-[13px] text-(--color-text-muted)">
          Tokens are issued for one exact address. These three have to be the same, scheme, host and path, or every call fails with invalid_audience.
        </p>
      </div>
      <ol className="grid gap-2">
        {rows.map(([title, where], i) => (
          <li
            key={title}
            className={cn(
              "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-4 py-3 transition-all duration-300",
              n > i ? "border-(--color-primary) bg-(--color-primary-soft) opacity-100" : "border-(--color-border-subtle) opacity-40",
            )}
          >
            <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold", n > i ? "bg-(--color-primary) text-white" : "bg-(--color-surface-subtle) text-(--color-text-muted)")}>
              {n > i ? <Check className="size-3.5" /> : i + 1}
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] font-medium text-(--color-text)">{title}</span>
              <span className="block text-[12px] text-(--color-text-muted)">{where}</span>
            </span>
            <span className="ml-auto max-w-full truncate font-mono text-[12.5px] text-(--color-text)">{uri}</span>
          </li>
        ))}
      </ol>
      <p className={cn("flex items-center gap-1.5 text-[13px] font-medium transition-opacity duration-300", n > rows.length ? "text-(--color-success-text) opacity-100" : "opacity-0")}>
        <CheckCircle2 className="size-4" /> All three match. Clients can now find AuthSec through this server.
      </p>
    </div>
  );
}

/** Scene: the application's Tools tab, where the manifest's tools get their scopes. */
export function ToolsScene({ ctx, tools, onDone }: SceneProps & { tools: ServerTool[] }) {
  // Beat 1: the tools arrive from the manifest. Then each suggestion is applied in turn.
  const beat = useTicker(tools.length + 1, 1300, onDone);
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-(--color-border-subtle) bg-(--color-surface-raised)">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--color-border-subtle) px-4 py-3">
        <div>
          <p className="text-[13px] font-semibold text-(--color-text)">{appName(ctx)} · Tools</p>
          <p className="text-[12px] text-(--color-text-muted)">From the SDK&apos;s manifest. A tool with no scope is blocked for everyone until you map it.</p>
        </div>
        <span className="rounded-full bg-(--color-surface-subtle) px-2.5 py-1 text-[11px] font-medium text-(--color-text-muted)">source: sdk_manifest</span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full text-left text-[13px]">
          <thead className="text-[11px] tracking-wide text-(--color-text-muted) uppercase">
            <tr className="border-b border-(--color-border-subtle)">
              <th className="px-4 py-2 font-semibold">Tool</th>
              <th className="px-4 py-2 font-semibold">Suggested by the SDK</th>
              <th className="px-4 py-2 font-semibold">Required scope</th>
            </tr>
          </thead>
          <tbody>
            {tools.map((t, i) => {
              const mapped = beat >= i + 2;
              return (
                <tr key={t.name} className={cn("border-b border-(--color-border-subtle) transition-opacity duration-300", beat >= 1 ? "opacity-100" : "opacity-0")}>
                  <td className="px-4 py-3">
                    <p className="font-mono text-[12.5px] text-(--color-text)">{t.name}</p>
                    <p className="text-[12px] text-(--color-text-muted)">{t.description}</p>
                  </td>
                  <td className="px-4 py-3 font-mono text-[12px] text-(--color-text-muted)">{t.scope}</td>
                  <td className="px-4 py-3">
                    {mapped ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-(--color-success-soft) px-2 py-0.5 font-mono text-[12px] text-(--color-success-text)">
                        <Check className="size-3" /> {t.scope}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-md bg-(--color-warning-soft) px-2 py-0.5 text-[12px] text-(--color-warning-text)">
                        Unmapped · blocked
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="px-4 py-3 text-[12px] leading-5 text-(--color-text-muted)">
          Then give a role these scopes on the Roles and Access tabs, and launch. A running server picks up mapping changes within about 30 seconds, with no
          redeploy.
        </p>
      </div>
    </div>
  );
}

interface Gate {
  request: string;
  token: string;
  status: string;
  result: string;
  allow: boolean;
}

/** Scene: the docs' "what you'll have at the end" table, played request by request. */
export function GatesScene({ tools, onDone }: { tools: ServerTool[]; onDone?: () => void }) {
  const [read, write] = tools;
  const gates: Gate[] = [
    { request: "POST /mcp · tools/list", token: "no token", status: "401", result: "WWW-Authenticate tells the agent where to get a token", allow: false },
    { request: "POST /mcp · tools/list", token: "bad or revoked token", status: "401", result: "Signature check or live introspection failed", allow: false },
    { request: `tools/call ${write.name}`, token: `token with ${read.scope}`, status: "403", result: `insufficient_scope: needs ${write.scope}`, allow: false },
    { request: `tools/call ${read.name} {a: 2, b: 3}`, token: `token with ${read.scope}`, status: "200", result: "Your tool runs and returns 5", allow: true },
  ];
  const shown = useTicker(gates.length, 1300, onDone);
  const checks: Array<[string, string, string]> = [
    ["1. Token valid?", "JWT signature + live introspection", "401"],
    ["2. Which tool?", "Parse the tools/call request", "—"],
    ["3. Scopes sufficient?", "Token's scopes vs. the tool's required scope", "403"],
  ];
  return (
    <div className="flex h-full flex-col gap-3 overflow-auto rounded-xl border border-(--color-border-subtle) p-4">
      <div className="grid gap-2 sm:grid-cols-3">
        {checks.map(([title, check, fail]) => (
          <div key={title} className="rounded-lg border border-(--color-border-subtle) px-3 py-2">
            <p className="text-[13px] font-semibold text-(--color-text)">{title}</p>
            <p className="text-[12px] text-(--color-text-muted)">{check}</p>
            <p className="mt-1 font-mono text-[11.5px] text-(--color-text-muted)">fails with {fail}</p>
          </div>
        ))}
      </div>
      <ol className="grid gap-2" role="log" aria-live="polite">
        {gates.slice(0, shown).map((g, i) => (
          <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-(--color-border-subtle) px-4 py-2.5">
            <span
              className={cn(
                "rounded-md px-2 py-0.5 font-mono text-[12px] font-semibold",
                g.allow ? "bg-(--color-success-soft) text-(--color-success-text)" : "bg-(--color-danger-soft) text-(--color-danger-text)",
              )}
            >
              {g.status}
            </span>
            <span className="font-mono text-[12.5px] text-(--color-text)">{g.request}</span>
            <span className="text-[12px] text-(--color-text-muted)">· {g.token}</span>
            <span className="basis-full text-[12.5px] text-(--color-text-muted) sm:ml-auto sm:basis-auto">{g.result}</span>
          </li>
        ))}
      </ol>
      <p className="text-[12px] text-(--color-text-muted)">
        Your tool code only ran for the last request. You wrote no token parsing, JWKS fetching or scope checks: <span className="font-mono">mount_mcp</span>{" "}
        did all of it.
      </p>
    </div>
  );
}

// ── Finish ────────────────────────────────────────────────────────────────────

export function FinishScene({ title, body, action, onAction, onReplay }: { title: string; body: string; action: string; onAction: () => void; onReplay: () => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center overflow-auto rounded-xl border border-(--color-border-subtle) px-6 py-6 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-(--color-success-soft)">
        <CheckCircle2 className="size-7 text-(--color-success)" />
      </span>
      <h3 className="mt-4 text-[18px] font-semibold text-(--color-text)">{title}</h3>
      <p className="mt-2 max-w-lg text-[13px] leading-5 text-(--color-text-muted)">{body}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={onAction}
          className="inline-flex items-center gap-1.5 rounded-lg bg-(--color-primary) px-4 py-2 text-[13px] font-medium text-white hover:opacity-90"
        >
          {action}
          <ArrowRight className="size-4" />
        </button>
        <button
          type="button"
          onClick={onReplay}
          className="rounded-lg border border-(--color-border-subtle) px-4 py-2 text-[13px] font-medium text-(--color-text) hover:bg-(--color-surface-subtle)"
        >
          Watch again
        </button>
      </div>
      <p className="mt-4 flex items-center gap-1.5 text-[12px] text-(--color-text-muted)">
        <Hourglass className="size-3.5 shrink-0" />
        Opens Tutorial mode&apos;s sample workspace. Nothing here touches your real data; exit Tutorial mode to go back.
      </p>
    </div>
  );
}
