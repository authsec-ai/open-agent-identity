import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { toast } from "react-hot-toast";
import { Link } from "react-router-dom";
import { ExternalLink, Lightbulb, Pause, Play, RotateCcw, Send, SkipForward, Sparkles, Square } from "lucide-react";

import {
  useCallPlaygroundToolMutation,
  useGetPlaygroundQuery,
  useLazyGetPlaygroundRunQuery,
  usePlaygroundThinkMutation,
  usePlaygroundRunStepMutation,
  useSetPlaygroundAgentAccessMutation,
  useSetPlaygroundRoleMutation,
  useStartPlaygroundRunMutation,
  type PlaygroundPersonKey,
  type PlaygroundRole,
  type PlaygroundRun,
  type PlaygroundState,
} from "@/app/api/playgroundApi";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { resolveWorkspaceId } from "@/utils/workspace";
import { FlowDiagram } from "./FlowDiagram";
import { RichText } from "./glossary";
import {
  ACTORS,
  STORIES,
  StoryStopped,
  agentStory,
  type Actor,
  type Beat,
  type Story,
  type StoryActions,
  type StoryContext,
} from "./storyEngine";

const EXAMPLE_PROMPTS = [
  "What notes do I have?",
  "Write a note called Standup with three bullet points for today.",
  "Read every note and save a one-line summary of them as a new note.",
  "Delete the Welcome note.",
];

/**
 * Plays a story on its own: the diagram fills in arrow by arrow and each
 * beat is told in plain words beside it. Pause, step with Next, or stop at
 * any time; a story puts back any setting it changed.
 */

const BASE_MS = 3200; // time to read one beat at 1x

class Pacer {
  paused = false;
  speed = 1;
  stopped = false;
  private skip = false;

  async wait(ms = BASE_MS): Promise<void> {
    let waited = 0;
    this.skip = false;
    for (;;) {
      if (this.stopped) throw new StoryStopped();
      if (this.skip) {
        this.skip = false;
        return;
      }
      if (!this.paused) {
        waited += 100;
        if (waited >= ms / this.speed) return;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  next() {
    this.skip = true;
  }
  check() {
    if (this.stopped) throw new StoryStopped();
  }
}

/**
 * What a story changed, kept in localStorage until it's put back, so a story
 * cut short by closing the page is undone the next time the page opens.
 */
interface Restore {
  roles: Partial<Record<PlaygroundPersonKey, PlaygroundRole>>;
  allowed?: boolean;
}
const restoreKey = () => `authsec.playground.restore.${resolveWorkspaceId() ?? "default"}`;
function loadRestore(): Restore | null {
  try {
    const raw = localStorage.getItem(restoreKey());
    return raw ? (JSON.parse(raw) as Restore) : null;
  } catch {
    return null;
  }
}
function saveRestore(r: Restore | null) {
  try {
    if (r) localStorage.setItem(restoreKey(), JSON.stringify(r));
    else localStorage.removeItem(restoreKey());
  } catch {
    /* storage unavailable: the story still puts things back when it ends */
  }
}

type Status = "idle" | "playing" | "paused" | "done" | "stopped" | "failed";

function errorText(err: unknown): string {
  const e = err as { status?: number | string; data?: { error_description?: string; error?: string } };
  if (e?.status === "FETCH_ERROR") return "AuthSec isn't reachable. Check the server is running, then press Play again.";
  const data = e?.data;
  const base = data?.error_description || data?.error || (err as Error)?.message;
  if (base) return base;
  return typeof e?.status === "number" ? `AuthSec answered ${e.status}. Press Play again.` : "Something went wrong.";
}

function DetailBlock({ beat }: { beat: Beat }) {
  const d = beat.detail;
  if (!d) return null;
  const parts: [string, unknown][] = [];
  if (d.http) parts.push(["HTTP status", d.http]);
  if (d.wwwAuth) parts.push(["WWW-Authenticate", d.wwwAuth]);
  if (d.claims) parts.push(["Token, decoded", d.claims]);
  if (d.request) parts.push(["Request", d.request]);
  if (d.response) parts.push(["Response", d.response]);
  return (
    <div className="mt-1.5 space-y-1.5">
      {parts.map(([k, v]) => (
        <div key={k}>
          <p className="text-[11px] font-medium text-muted-foreground">{k}</p>
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded bg-muted/60 p-1.5 font-mono text-[11px]">
            {typeof v === "string" || typeof v === "number" ? String(v) : JSON.stringify(v, null, 2)}
          </pre>
        </div>
      ))}
    </div>
  );
}

export interface StoryPlayerHandle {
  play(storyKey: string): void;
}

export const StoryPlayer = forwardRef<
  StoryPlayerHandle,
  {
    state: PlaygroundState;
    /** Start this story as soon as the player is on screen. */
    autoPlay?: string | null;
    onAutoPlayed?: () => void;
  }
>(function StoryPlayer({ state, autoPlay, onAutoPlayed }, ref) {
  const { refetch } = useGetPlaygroundQuery();
  const [startRun] = useStartPlaygroundRunMutation();
  const [runStep] = usePlaygroundRunStepMutation();
  const [callTool] = useCallPlaygroundToolMutation();
  const [setRole] = useSetPlaygroundRoleMutation();
  const [setAgentAccess] = useSetPlaygroundAgentAccessMutation();
  const [getRun] = useLazyGetPlaygroundRunQuery();
  const [think] = usePlaygroundThinkMutation();

  const [storyKey, setStoryKey] = useState(STORIES[0].key);
  /** The story on screen (a guided one, or a prompt to the AI agent). */
  const [active, setActive] = useState<Story | null>(null);
  const [prompt, setPrompt] = useState("");
  const [askAs, setAskAs] = useState<PlaygroundPersonKey>("sam");
  const [beats, setBeats] = useState<Beat[]>([]);
  const [current, setCurrent] = useState<number>();
  const [status, setStatus] = useState<Status>("idle");
  const [speed, setSpeed] = useState(1);
  const [selfSignIn, setSelfSignIn] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string>();
  /** Manual sign-in: the page to open, while the story waits for it. */
  const [signInUrl, setSignInUrl] = useState<string | null>(null);

  const pacer = useRef(new Pacer());
  const stateRef = useRef(state);
  stateRef.current = state;
  const nextId = useRef(0);
  const story = active ?? STORIES.find((s) => s.key === storyKey) ?? STORIES[0];
  const ai = state.ai;
  const modelName = ai?.model ? ai.model.split("/").pop()! : "AI model";
  const busy = status === "playing" || status === "paused";

  useEffect(() => () => void (pacer.current.stopped = true), []);

  // A story cut short last time (page closed mid-way): put its changes back.
  const restoring = useRef(false);
  useEffect(() => {
    const r = loadRestore();
    if (!r || restoring.current) return;
    restoring.current = true;
    void (async () => {
      try {
        for (const [person, role] of Object.entries(r.roles) as [PlaygroundPersonKey, PlaygroundRole][]) {
          await setRole({ person, role }).unwrap();
        }
        if (r.allowed !== undefined) await setAgentAccess(r.allowed).unwrap();
        saveRestore(null);
        toast("Put back the settings a story changed before it was cut short.");
      } catch {
        /* try again next time */
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the newest line of the story in view.
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [beats.length, status]);

  const refresh = useCallback(async () => {
    const r = await refetch();
    if (r.data) stateRef.current = r.data;
  }, [refetch]);

  const play = useCallback(
    async (chosen: Story) => {
      pacer.current.stopped = true;
      const p = new Pacer();
      p.speed = speed;
      pacer.current = p;
      nextId.current = 0;
      setActive(chosen);
      setBeats([]);
      setOpen(new Set());
      setCurrent(undefined);
      setError(undefined);
      setStatus("playing");

      // A story replaced by a newer one still winds down (and puts back what
      // it changed), but it no longer writes to the screen.
      const live = () => pacer.current === p;
      const push = (b: Omit<Beat, "id">) => {
        if (!live()) return;
        const beat = { ...b, id: nextId.current++ };
        setBeats((prev) => [...prev, beat]);
        setCurrent(beat.id);
      };

      // What this story set, so it reads right before the page's copy of
      // the Playground catches up.
      const roles: Partial<Record<PlaygroundPersonKey, PlaygroundRole>> = {};
      let allowed: boolean | undefined;
      const original: Restore = { roles: {} };
      const remember = () => saveRestore(original);
      const act: StoryActions = {
        state: () => {
          const st = stateRef.current;
          return {
            ...st,
            agent: { ...st.agent, allowed: allowed ?? st.agent.allowed },
            people: st.people.map((x) => ({ ...x, role: roles[x.person] ?? x.role })),
          };
        },
        start: async (person, auto) => {
          p.check();
          return startRun({ person, auto }).unwrap();
        },
        waitForSignIn: async (runId, authorizeUrl) => {
          // The window opens from your click on the button the player shows
          // (browsers block pop-ups that don't come from a click).
          if (live()) setSignInUrl(authorizeUrl);
          try {
            const until = Date.now() + 5 * 60_000;
            while (Date.now() < until) {
              await p.wait(1500);
              const r = await getRun(runId, false).unwrap();
              if (r.run.steps.sign_in) return r.run;
            }
            throw new Error("The sign-in wasn't finished in 5 minutes.");
          } finally {
            if (live()) setSignInUrl(null);
          }
        },
        step: async (runId, s) => {
          p.check();
          return (await runStep({ id: runId, step: s }).unwrap()).run as PlaygroundRun;
        },
        call: async (runId, tool, args) => {
          p.check();
          return (await callTool({ id: runId, tool, arguments: args }).unwrap()).call;
        },
        setRole: async (person, role) => {
          if (!(person in original.roles)) {
            original.roles[person] = act.state().people.find((x) => x.person === person)?.role;
            remember();
          }
          await setRole({ person, role }).unwrap();
          roles[person] = role;
          await refresh();
        },
        setAgentAccess: async (next) => {
          if (original.allowed === undefined) {
            original.allowed = act.state().agent.allowed;
            remember();
          }
          await setAgentAccess(next).unwrap();
          allowed = next;
          await refresh();
        },
        think: async (runId, messages) => {
          p.check();
          const r = await think({ id: runId, messages }).unwrap();
          p.check();
          return r;
        },
      };
      const ctx: StoryContext = {
        act,
        auto: !selfSignIn,
        emit: async (b) => {
          p.check();
          push(b);
          await p.wait();
        },
        log: push,
      };

      try {
        await refresh();
        await chosen.run(ctx);
        if (!p.stopped && live()) setStatus("done");
      } catch (err) {
        if (!live()) {
          // Replaced by a newer story: nothing to show.
        } else if (err instanceof StoryStopped) {
          setStatus("stopped");
        } else {
          setError(errorText(err));
          setStatus("failed");
        }
      } finally {
        // The story has put back what it changed (or tried to, and said so).
        // The undo record belongs to whichever story is current.
        if (live()) saveRestore(null);
        await refresh().catch(() => undefined);
      }
    },
    [speed, selfSignIn, startRun, runStep, callTool, setRole, setAgentAccess, getRun, think, refresh],
  );

  const playKey = (key: string) => {
    const chosen = STORIES.find((s) => s.key === key);
    if (chosen) void play(chosen);
  };
  useImperativeHandle(ref, () => ({ play: playKey }));

  // Started from outside (the intro's "Watch a story"). Done here, not by the
  // parent through the ref, so it survives React's dev-mode remount, whose
  // cleanup stops whatever was playing.
  useEffect(() => {
    if (!autoPlay) return;
    const chosen = STORIES.find((s) => s.key === autoPlay);
    if (chosen) void play(chosen);
    onAutoPlayed?.();
  }, [autoPlay, play, onAutoPlayed]);

  const ask = (text = prompt) => {
    const t = text.trim();
    if (!t) return;
    setPrompt(t);
    void play(agentStory(t, askAs, modelName));
  };

  const names: Record<Actor, string> = {
    person: state.people.find((x) => x.person === story.person)?.name ?? "Person",
    agent: state.agent.name,
    authsec: "AuthSec",
    notes: "Notes server",
    model: "AI model",
  };

  const togglePause = () => {
    pacer.current.paused = !pacer.current.paused;
    setStatus(pacer.current.paused ? "paused" : "playing");
  };
  const changeSpeed = (v: number) => {
    setSpeed(v);
    pacer.current.speed = v;
  };

  return (
    <section className="rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Watch the agent work</h2>
          <p className="text-sm text-muted-foreground">
            Ask the agent something, or play a guided story. Every token and call is real; the Playground tells you what happens, step
            by step.
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={selfSignIn} onCheckedChange={setSelfSignIn} disabled={busy} aria-label="Sign in yourself" />
          Sign in yourself
        </label>
      </div>

      <div className="mt-3 rounded-md border bg-background p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-sm font-medium">
            <Sparkles className="size-4 text-primary" /> Ask the agent
          </p>
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            as
            {state.people.map((x) => (
              <button
                key={x.person}
                type="button"
                disabled={busy}
                onClick={() => setAskAs(x.person)}
                className={cn(
                  "rounded px-2 py-0.5",
                  askAs === x.person ? "bg-primary text-primary-foreground" : "border hover:bg-muted",
                )}
              >
                {x.name} ({x.role === "none" ? "no access" : x.role})
              </button>
            ))}
          </div>
        </div>
        {ai?.enabled ? (
          <>
            <div className="mt-2 flex gap-2">
              <Textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !busy) {
                    e.preventDefault();
                    ask();
                  }
                }}
                rows={2}
                maxLength={1000}
                disabled={busy}
                placeholder={`Tell the agent what to do with ${state.people.find((x) => x.person === askAs)?.name}'s notes…`}
                className="min-h-[60px] resize-none"
              />
              <Button className="self-end" onClick={() => ask()} disabled={busy || !prompt.trim()}>
                <Send className="size-4" />
                Ask
              </Button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {EXAMPLE_PROMPTS.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  disabled={busy}
                  onClick={() => ask(ex)}
                  className="rounded-full border px-2.5 py-0.5 text-xs text-muted-foreground hover:bg-muted disabled:opacity-50"
                >
                  {ex}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">
              A real AI model ({ai.model}) picks the tools. Its key stays on the server, and it never sees a token. Want a back-and-forth
              conversation? Use the{" "}
              <Link to="/playground" className="font-medium text-primary hover:underline">
                Chat tab
              </Link>
              .
            </p>
          </>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">
            The AI agent isn't set up on this server yet. Add <code className="font-mono text-xs">PLAYGROUND_AI_API_KEY</code> (or{" "}
            <code className="font-mono text-xs">NVIDIA_API_KEY</code>) to the server's environment and restart it. The guided stories
            below work without it.
          </p>
        )}
      </div>

      <p className="mt-4 text-sm font-medium">Or play a guided story</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {STORIES.map((s, i) => (
          <button
            key={s.key}
            type="button"
            disabled={busy}
            onClick={() => {
              setStoryKey(s.key);
              if (active?.key !== s.key) {
                setActive(null);
                setBeats([]);
                setStatus("idle");
              }
            }}
            className={cn(
              "rounded-md border p-2.5 text-left transition-colors disabled:opacity-60",
              s.key === storyKey ? "border-primary bg-primary/5" : "hover:bg-muted/50",
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium">
                {i + 1}. {s.title}
              </span>
              <Badge variant="secondary" className="shrink-0 text-[10px]">
                {state.people.find((x) => x.person === s.person)?.name}
              </Badge>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{s.blurb}</p>
          </button>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!busy ? (
          <Button size="sm" variant={active?.key === "ask" ? "outline" : "default"} onClick={() => playKey(storyKey)}>
            {active?.key === storyKey ? <RotateCcw className="size-4" /> : <Play className="size-4" />}
            {active?.key === storyKey ? "Play again" : `Play "${STORIES.find((s) => s.key === storyKey)?.title}"`}
          </Button>
        ) : (
          <>
            <Button size="sm" variant="outline" onClick={togglePause}>
              {status === "paused" ? <Play className="size-4" /> : <Pause className="size-4" />}
              {status === "paused" ? "Resume" : "Pause"}
            </Button>
            <Button size="sm" variant="outline" onClick={() => pacer.current.next()}>
              <SkipForward className="size-4" />
              Next
            </Button>
            <Button size="sm" variant="ghost" onClick={() => (pacer.current.stopped = true)}>
              <Square className="size-4" />
              Stop
            </Button>
          </>
        )}
        <div className="flex items-center gap-0.5 rounded-md border p-0.5">
          {[1, 2].map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => changeSpeed(v)}
              className={cn("rounded px-2 py-0.5 text-xs", speed === v ? "bg-primary text-primary-foreground" : "text-muted-foreground")}
            >
              {v}x
            </button>
          ))}
        </div>
        <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          <Switch checked={showDetails} onCheckedChange={setShowDetails} aria-label="Show tokens and requests" />
          Show tokens and requests
        </label>
      </div>

      {signInUrl && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-md border border-primary/40 bg-primary/5 p-3 text-sm animate-in fade-in duration-300">
          <p className="mr-auto">
            Your turn: sign in as {names.person} (the password is under Who's here), then click Allow. The story carries on by
            itself.
          </p>
          <Button
            size="sm"
            onClick={() => {
              const win = window.open(signInUrl, "authsec-playground-signin", "popup,width=520,height=720");
              if (!win) toast("Your browser blocked the window. Use the link next to the button.");
            }}
          >
            <ExternalLink className="size-4" />
            Open the sign-in window
          </Button>
          <a href={signInUrl} target="_blank" rel="noreferrer" className="text-xs text-primary underline-offset-2 hover:underline">
            or open it in a new tab
          </a>
        </div>
      )}

      <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <FlowDiagram beats={beats} names={names} current={current} onSelect={setCurrent} actors={story.actors ?? ACTORS} />
        <ol ref={list} className="max-h-[540px] space-y-1.5 overflow-y-auto pr-1">
          {beats.length === 0 && (
            <li className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
              The story is told here, one step at a time. Underlined words explain themselves when you hover them.
            </li>
          )}
          {beats.map((b) => {
            const expanded = showDetails || open.has(b.id);
            return (
              <li
                key={b.id}
                onClick={() => setCurrent(b.id)}
                className={cn(
                  "rounded-md border p-2 text-sm transition-colors animate-in fade-in duration-300",
                  b.id === current ? "border-primary/50 bg-primary/5" : "border-transparent",
                  b.tone === "blocked" && "text-destructive",
                  b.tone === "setup" && "text-muted-foreground",
                )}
              >
                {b.tone === "blocked" && b.from !== b.to && (
                  <span className="mr-1.5 inline-block rounded bg-destructive/10 px-1.5 py-0.5 text-[11px] font-medium">
                    Refused by {b.from === "notes" ? "the Notes server" : "AuthSec"}
                  </span>
                )}
                <RichText text={b.say} />
                {b.detail && (
                  <>
                    {!showDetails && (
                      <button
                        type="button"
                        className="ml-1 text-xs text-primary underline-offset-2 hover:underline"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpen((prev) => {
                            const n = new Set(prev);
                            if (n.has(b.id)) n.delete(b.id);
                            else n.add(b.id);
                            return n;
                          });
                        }}
                      >
                        {expanded ? "hide details" : "details"}
                      </button>
                    )}
                    {expanded && <DetailBlock beat={b} />}
                  </>
                )}
              </li>
            );
          })}
          {status === "done" && (
            <li className="rounded-md border border-emerald-600/30 bg-emerald-500/5 p-3 text-sm animate-in fade-in duration-500">
              <p className="flex items-center gap-1.5 font-medium">
                <Lightbulb className="size-4 text-amber-500" /> What this shows
              </p>
              <p className="mt-1">{story.lesson}</p>
              <p className="mt-2 text-muted-foreground">Next: {story.tryNext}</p>
            </li>
          )}
          {status === "stopped" && (
            <li className="rounded-md border p-2 text-sm text-muted-foreground">Stopped. Anything the story changed was put back.</li>
          )}
          {status === "failed" && (
            <li className="rounded-md border border-destructive/40 p-2 text-sm text-destructive">
              The story couldn't go on: {error}
            </li>
          )}
        </ol>
      </div>
    </section>
  );
});
