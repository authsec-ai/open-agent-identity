import type {
  AIMessage,
  PlaygroundPersonKey,
  PlaygroundRole,
  PlaygroundRun,
  PlaygroundState,
  PlaygroundToolCall,
  RunStep,
} from "@/app/api/playgroundApi";
import { explainRunError } from "./idjagSteps";

/**
 * Stories the Playground plays on its own: each walks the ID-JAG flow for
 * real (every token and call is real) and tells what happens in plain words,
 * one beat at a time. A story that needs a setting (Sam's role, the company
 * rule) sets it, and always puts it back when it ends or is stopped.
 *
 * Story lines may mark glossary words as [[key|text]] (see glossary.tsx).
 */

export type Actor = "person" | "model" | "agent" | "authsec" | "notes";
export const ACTORS: Actor[] = ["person", "agent", "authsec", "notes"];
/** The AI agent's lanes: its model sits beside it. */
export const AI_ACTORS: Actor[] = ["person", "model", "agent", "authsec", "notes"];

export type BeatTone = "ok" | "blocked" | "info" | "setup" | "you";

export interface BeatDetail {
  claims?: Record<string, unknown>;
  request?: unknown;
  http?: number;
  wwwAuth?: string;
  response?: unknown;
}

export interface Beat {
  id: number;
  /** from === to: a note over that actor (a check, or something you did). */
  from: Actor;
  to: Actor;
  label: string;
  say: string;
  tone: BeatTone;
  detail?: BeatDetail;
}

export interface StoryActions {
  start(person: PlaygroundPersonKey, auto: boolean): Promise<{ run: PlaygroundRun; authorize_url: string }>;
  /** Manual sign-in: opens the sign-in window and waits until it's done. */
  waitForSignIn(runId: string, authorizeUrl: string): Promise<PlaygroundRun>;
  step(runId: string, step: "id-jag" | "token" | "revoke"): Promise<PlaygroundRun>;
  call(runId: string, tool: string, args?: Record<string, unknown>): Promise<PlaygroundToolCall>;
  setRole(person: PlaygroundPersonKey, role: PlaygroundRole): Promise<void>;
  setAgentAccess(allowed: boolean): Promise<void>;
  /** Asks the AI model for its next message (the key stays on the server). */
  think(runId: string, messages: AIMessage[]): Promise<{ message: AIMessage; model: string }>;
  /** The Playground as it is now. */
  state(): PlaygroundState;
}

export interface StoryContext {
  act: StoryActions;
  /** Shows a beat, then waits for the reader (respects pause and speed). */
  emit(beat: Omit<Beat, "id">): Promise<void>;
  /** Shows a beat without waiting; used while putting settings back. */
  log(beat: Omit<Beat, "id">): void;
  auto: boolean;
}

export interface Story {
  key: string;
  title: string;
  blurb: string;
  person: PlaygroundPersonKey;
  /** Lanes on the diagram (default ACTORS). */
  actors?: Actor[];
  /** What the story shows, said once it ends. */
  lesson: string;
  tryNext: string;
  run(ctx: StoryContext): Promise<void>;
}

export class StoryStopped extends Error {
  constructor() {
    super("stopped");
  }
}

// ── helpers ────────────────────────────────────────────────────────────────

function personName(state: PlaygroundState, person: PlaygroundPersonKey): string {
  return state.people.find((p) => p.person === person)?.name ?? person;
}

function roleOf(state: PlaygroundState, person: PlaygroundPersonKey): PlaygroundRole {
  return state.people.find((p) => p.person === person)?.role ?? "none";
}

/** "an editor", "a viewer". */
function aRole(role: string): string {
  return `${/^[aeiou]/.test(role) ? "an" : "a"} ${role}`;
}

function scopesList(scope?: string): string {
  const s = (scope ?? "").split(" ").filter((x) => x && !["openid", "profile"].includes(x));
  return s.length ? s.join(", ") : "nothing";
}

function stepFailure(step?: RunStep): string {
  return explainRunError(step?.error, step?.error_description);
}

interface Setup {
  roles?: Partial<Record<PlaygroundPersonKey, PlaygroundRole>>;
  agentAllowed?: boolean;
}

/** Applies what a story needs, runs it, and always puts things back. */
async function withSetup(ctx: StoryContext, setup: Setup, body: () => Promise<void>): Promise<void> {
  const state = ctx.act.state();
  const undo: { say: string; run: () => Promise<void> }[] = [];
  try {
    for (const [person, role] of Object.entries(setup.roles ?? {}) as [PlaygroundPersonKey, PlaygroundRole][]) {
      const before = roleOf(state, person);
      if (before === role) continue;
      await ctx.act.setRole(person, role);
      undo.push({ say: before === "none" ? `${personName(state, person)} has no access again.` : `${personName(state, person)} is ${aRole(before)} again.`, run: () => ctx.act.setRole(person, before) });
      await ctx.emit({
        from: "authsec",
        to: "authsec",
        label: `Setup: ${personName(state, person)} → ${role}`,
        say: `For this story ${personName(state, person)} needs to be ${role === "none" ? "without access" : aRole(role)}, so the Playground set that. It goes back when the story ends.`,
        tone: "setup",
      });
    }
    if (setup.agentAllowed !== undefined && state.agent.allowed !== setup.agentAllowed) {
      const before = state.agent.allowed;
      await ctx.act.setAgentAccess(setup.agentAllowed);
      undo.push({
        say: `The [[company-rule]] is ${before ? "on" : "off"} again.`,
        run: () => ctx.act.setAgentAccess(before),
      });
      await ctx.emit({
        from: "authsec",
        to: "authsec",
        label: setup.agentAllowed ? "Setup: allow the agent" : "You: block the agent",
        say: setup.agentAllowed
          ? "For this story the [[company-rule]] has to let the agent reach the Notes server, so the Playground switched it on."
          : "You (the company) switch the [[company-rule]] off: Playground Notes Agent may no longer reach the Notes server. Nobody tells Sam or the Notes server.",
        tone: "you",
      });
    }
    await body();
  } finally {
    for (const u of undo.reverse()) {
      try {
        await u.run();
        ctx.log({ from: "authsec", to: "authsec", label: "Put back", say: u.say, tone: "setup" });
      } catch {
        ctx.log({ from: "authsec", to: "authsec", label: "Couldn't put back", say: `Couldn't undo a change: ${u.say} Check the levers below.`, tone: "blocked" });
      }
    }
  }
}

/** Sign-in: returns the run once signed in, or null if it failed. */
async function signIn(ctx: StoryContext, person: PlaygroundPersonKey, opening?: Omit<Beat, "id">): Promise<PlaygroundRun | null> {
  const state = ctx.act.state();
  const name = personName(state, person);
  await ctx.emit(
    opening ?? {
      from: "person",
      to: "agent",
      label: "Help me with my notes",
      say: `${name} opens the Notes Assistant and asks its [[agent]] to work on their notes.`,
      tone: "info",
    },
  );
  await ctx.emit({
    from: "agent",
    to: "authsec",
    label: `Sign ${name} in`,
    say: ctx.auto
      ? `The agent can't use ${name}'s password, so it sends ${name} to AuthSec to sign in. In this demo AuthSec types ${name}'s test password and allows the [[consent]] page for them.`
      : `The agent can't use ${name}'s password, so it sends ${name} to AuthSec to sign in. That part is yours: open the sign-in window, sign in as ${name} and click Allow on the [[consent]] page.`,
    tone: "info",
  });
  const started = await ctx.act.start(person, ctx.auto);
  const run = ctx.auto ? started.run : await ctx.act.waitForSignIn(started.run.id, started.authorize_url);
  const step = run.steps.sign_in;
  if (step?.status !== "done") {
    await ctx.emit({ from: "authsec", to: "agent", label: "Sign-in failed", say: stepFailure(step), tone: "blocked", detail: { request: step?.request, http: step?.http_status } });
    return null;
  }
  await ctx.emit({
    from: "authsec",
    to: "agent",
    label: "ID token",
    say: `AuthSec checks the password and gives the agent an [[id-token]]: proof that ${name} signed in. It doesn't open the Notes server by itself.`,
    tone: "ok",
    detail: { claims: step.claims, request: step.request, http: step.http_status },
  });
  return run;
}

/** ID-JAG: true if issued. */
async function idJag(ctx: StoryContext, run: PlaygroundRun, person: PlaygroundPersonKey): Promise<boolean> {
  const name = personName(ctx.act.state(), person);
  await ctx.emit({
    from: "agent",
    to: "authsec",
    label: "Ask for an ID-JAG",
    say: `The agent hands the ID token back and asks AuthSec for an [[id-jag|ID-JAG]] to the Notes server, with every [[scope|permission]] it might want.`,
    tone: "info",
  });
  const after = await ctx.act.step(run.id, "id-jag");
  const step = after.steps.id_jag;
  if (step?.status !== "done") {
    const denied = step?.error === "access_denied";
    await ctx.emit({
      from: "authsec",
      to: "agent",
      label: denied ? "Blocked by company rule" : "Refused",
      say: denied
        ? "AuthSec checks the [[company-rule]]: this agent may not reach the Notes server. No ID-JAG, so the agent can't even knock on the Notes server's door."
        : stepFailure(step),
      tone: "blocked",
      detail: { request: step?.request, http: step?.http_status },
    });
    return false;
  }
  await ctx.emit({
    from: "authsec",
    to: "agent",
    label: "ID-JAG",
    say: `The company rule allows this agent, so AuthSec issues an ID-JAG: a short-lived pass naming ${name}, the agent and the Notes server. It can be used once.`,
    tone: "ok",
    detail: { claims: step.claims, request: step.request, http: step.http_status },
  });
  return true;
}

/** Access token: true if issued. */
async function token(ctx: StoryContext, run: PlaygroundRun, person: PlaygroundPersonKey): Promise<boolean> {
  const state = ctx.act.state();
  const name = personName(state, person);
  await ctx.emit({
    from: "agent",
    to: "authsec",
    label: "Trade ID-JAG for a token",
    say: "The agent trades the ID-JAG for an [[access-token]] to the Notes server.",
    tone: "info",
  });
  const after = await ctx.act.step(run.id, "token");
  const step = after.steps.token;
  if (step?.status !== "done") {
    await ctx.emit({ from: "authsec", to: "agent", label: "Refused", say: stepFailure(step), tone: "blocked", detail: { request: step?.request, http: step?.http_status } });
    return false;
  }
  const role = roleOf(state, person);
  const dropped = step.dropped_scopes ?? [];
  await ctx.emit({
    from: "authsec",
    to: "authsec",
    label: `Role check: ${role}`,
    say: dropped.length
      ? `AuthSec checks ${name}'s [[role]]: ${role}. The agent asked for more than that, so AuthSec drops ${dropped.join(", ")}.`
      : `AuthSec checks ${name}'s [[role]]: ${role}. It allows everything the agent asked for.`,
    tone: "info",
  });
  await ctx.emit({
    from: "authsec",
    to: "agent",
    label: "Access token",
    say: `The agent gets a token that carries only ${scopesList(step.scope)}. Whatever it was hoping for, this is all it can do.`,
    tone: "ok",
    detail: { claims: step.claims, request: step.request, http: step.http_status },
  });
  return true;
}

const TOOL_SAYS: Record<string, string> = {
  list_notes: "The Notes server checks the token on the call and lists the notes.",
  get_note: "The Notes server checks the token and returns the note.",
  create_note: "The Notes server checks the token: notes:write is there, so it creates the note.",
  delete_note: "The Notes server checks the token: notes:delete is there, so it deletes the note.",
};

/** One tool call. Returns the call. */
async function call(
  ctx: StoryContext,
  run: PlaygroundRun,
  tool: string,
  args: Record<string, unknown> | undefined,
  ask: string,
): Promise<PlaygroundToolCall> {
  await ctx.emit({ from: "agent", to: "notes", label: tool, say: ask, tone: "info" });
  const res = await ctx.act.call(run.id, tool, args);
  const rpcError = (res.response as { error?: { message?: string } } | undefined)?.error;
  const ok = res.http_status === 200 && !rpcError;
  await ctx.emit({
    from: "notes",
    to: "agent",
    label: ok ? "200 OK" : `${res.http_status} refused`,
    say: ok
      ? TOOL_SAYS[tool] ?? "The Notes server accepts the call."
      : res.reason || rpcError?.message || "The Notes server refuses the call.",
    tone: ok ? "ok" : "blocked",
    detail: { request: res.request, http: res.http_status, wwwAuth: res.www_authenticate, response: res.response },
  });
  return res;
}

function createdNoteId(res: PlaygroundToolCall): string | undefined {
  const text = (res.response as { result?: { content?: { text?: string }[] } } | undefined)?.result?.content?.[0]?.text;
  try {
    return text ? (JSON.parse(text) as { id?: string }).id : undefined;
  } catch {
    return undefined;
  }
}

function noteArgs(state: PlaygroundState, person: PlaygroundPersonKey) {
  return { title: `Note from ${personName(state, person)}'s agent`, body: `Written by ${state.agent.name} for ${personName(state, person)}.` };
}

// ── the stories ────────────────────────────────────────────────────────────

export const STORIES: Story[] = [
  {
    key: "sam-writes",
    title: "Sam writes a note",
    blurb: "The whole flow, start to finish. The agent asks for everything; Sam's role decides what it gets.",
    person: "sam",
    lesson:
      "The agent asked for read, write and delete. AuthSec gave it only what Sam's role allows, and the Notes server enforced that on every call. Sam never shared a password with the agent.",
    tryNext: "Play \"Alex only reads\" to see the same agent with a different person.",
    async run(ctx) {
      await withSetup(ctx, { roles: { sam: "editor" }, agentAllowed: true }, async () => {
        const run = await signIn(ctx, "sam");
        if (!run || !(await idJag(ctx, run, "sam")) || !(await token(ctx, run, "sam"))) return;
        const state = ctx.act.state();
        await call(ctx, run, "list_notes", undefined, "The agent calls list_notes with the token, to see Sam's notes.");
        const created = await call(ctx, run, "create_note", noteArgs(state, "sam"), "The agent calls create_note to write a new note for Sam.");
        const id = createdNoteId(created);
        await call(ctx, run, "delete_note", id ? { id } : {}, "Then it tries delete_note on that note. Sam is an editor, not an admin.");
      });
    },
  },
  {
    key: "alex-reads",
    title: "Alex only reads",
    blurb: "Same agent, same app, a different person. Alex is a viewer.",
    person: "alex",
    lesson:
      "Nothing about the agent changed. Because Alex is a viewer, the token carried only notes:read, so writing and deleting were refused. Access follows the person the agent works for.",
    tryNext: "Play \"Company blocks the agent\" to stop the agent for everyone at once.",
    async run(ctx) {
      await withSetup(ctx, { roles: { alex: "viewer" }, agentAllowed: true }, async () => {
        const run = await signIn(ctx, "alex");
        if (!run || !(await idJag(ctx, run, "alex")) || !(await token(ctx, run, "alex"))) return;
        const state = ctx.act.state();
        await call(ctx, run, "list_notes", undefined, "The agent calls list_notes for Alex.");
        await call(ctx, run, "create_note", noteArgs(state, "alex"), "It tries create_note. Alex is a viewer.");
        const first = state.notes[0]?.id;
        await call(ctx, run, "delete_note", first ? { id: first } : {}, "And delete_note on one of the notes.");
      });
    },
  },
  {
    key: "company-blocks",
    title: "Company blocks the agent",
    blurb: "The company turns this agent off. Sam signs in as usual, but the agent gets nowhere.",
    person: "sam",
    lesson:
      "The company decided at AuthSec, before any token reached the Notes server. Sam didn't have to do anything and the Notes server didn't need a change: one rule stopped the agent.",
    tryNext: "Play \"Role changes mid-run, then revoke\" to take access away while the agent is working.",
    async run(ctx) {
      await withSetup(ctx, { roles: { sam: "editor" }, agentAllowed: false }, async () => {
        const run = await signIn(ctx, "sam");
        if (!run) return;
        await idJag(ctx, run, "sam");
      });
    },
  },
  {
    key: "role-change-revoke",
    title: "Role changes mid-run, then revoke",
    blurb: "Sam is demoted while the agent is working, then you cut the agent off.",
    person: "sam",
    lesson:
      "A token isn't a promise. AuthSec re-checks the person's role on every call, so the demotion took effect at once, and revoking ended the agent's access without touching Sam's account.",
    tryNext: "Change a lever below (like the scope a tool needs) and play a story again.",
    async run(ctx) {
      await withSetup(ctx, { roles: { sam: "editor" }, agentAllowed: true }, async () => {
        let run = await signIn(ctx, "sam");
        if (!run || !(await idJag(ctx, run, "sam")) || !(await token(ctx, run, "sam"))) return;
        const state = ctx.act.state();
        await call(ctx, run, "create_note", noteArgs(state, "sam"), "The agent writes a note for Sam. Sam is an editor, so this works.");

        await ctx.act.setRole("sam", "viewer");
        try {
          await ctx.emit({
            from: "authsec",
            to: "authsec",
            label: "You: make Sam a viewer",
            say: "Now you (the admin) make Sam a viewer, while the agent still holds its token. Nobody tells the agent.",
            tone: "you",
          });
          await call(ctx, run, "create_note", noteArgs(state, "sam"), "The agent tries to write another note with the same token.");
        } finally {
          await ctx.act.setRole("sam", "editor");
        }
        await ctx.emit({
          from: "authsec",
          to: "authsec",
          label: "You: make Sam an editor again",
          say: "You make Sam an editor again. The old token stays off; the agent has to ask again.",
          tone: "you",
        });

        if (!(await idJag(ctx, run, "sam")) || !(await token(ctx, run, "sam"))) return;
        await call(ctx, run, "list_notes", undefined, "With a fresh token the agent lists the notes.");

        await ctx.emit({
          from: "authsec",
          to: "authsec",
          label: "You: revoke the agent's token",
          say: "Now you [[revoke]] the agent's token, say because it's acting strangely.",
          tone: "you",
        });
        run = await ctx.act.step(run.id, "revoke");
        await call(ctx, run, "list_notes", undefined, "The agent calls list_notes again with the revoked token.");
      });
    },
  },
];

// ── the AI agent ───────────────────────────────────────────────────────────

const AI_MAX_ROUNDS = 6;

/** Model text can't use the glossary markers. */
function quoteModel(text: string): string {
  return text.replace(/\[\[|\]\]/g, "").trim();
}

function short(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

function argsSummary(args: Record<string, unknown>): string {
  const parts = Object.entries(args).map(([k, v]) => `${k}: ${short(typeof v === "string" ? `"${v}"` : JSON.stringify(v), 40)}`);
  return parts.length ? ` (${parts.join(", ")})` : "";
}

/** What the model is told about one tool call's outcome. */
export function toolResultForModel(res: PlaygroundToolCall): string {
  const rpc = res.response as { result?: { content?: { text?: string }[] }; error?: { message?: string } } | undefined;
  if (res.http_status === 200 && !rpc?.error) {
    const text = rpc?.result?.content?.map((c) => c.text ?? "").join("\n") ?? "";
    return short(text || "Done.", 3000);
  }
  return JSON.stringify({
    refused: true,
    http_status: res.http_status,
    by: `AuthSec / the ${res.server ?? "Notes"} server`,
    reason: res.reason || rpc?.error?.message || "The call was refused.",
  });
}

/**
 * A story from a prompt: the person asks the agent in their own words, a
 * real AI model picks the Notes tools, and every call goes through AuthSec
 * with the run's real token. Nothing here is scripted except the narration.
 */
export function agentStory(prompt: string, person: PlaygroundPersonKey, model: string): Story {
  return {
    key: "ask",
    title: "Ask the agent",
    blurb: prompt,
    person,
    actors: AI_ACTORS,
    lesson:
      "The AI model chose what to do, but it never held a key. AuthSec gave the agent a token with only what the person's role allows, and the Notes server checked that token on every call, whatever the model asked for.",
    tryNext: "Change a role or the company rule below, then ask the same thing again.",
    async run(ctx) {
      const state = ctx.act.state();
      const name = personName(state, person);
      const run = await signIn(ctx, person, {
        from: "person",
        to: "agent",
        label: `"${short(prompt, 34)}"`,
        say: `${name} asks the [[agent]]: "${quoteModel(prompt)}"`,
        tone: "info",
      });
      if (!run || !(await idJag(ctx, run, person)) || !(await token(ctx, run, person))) return;

      const messages: AIMessage[] = [{ role: "user", content: prompt }];
      for (let round = 0; round < AI_MAX_ROUNDS; round++) {
        await ctx.emit({
          from: "agent",
          to: "model",
          label: round === 0 ? "Request + Notes tools" : "Results so far",
          say:
            round === 0
              ? `The agent sends ${name}'s request and the list of Notes tools to its AI model (${model}). The model never sees a token.`
              : "The agent sends the results back to the model and asks what's next.",
          tone: "info",
          detail: { request: messages[messages.length - 1] },
        });
        const { message } = await ctx.act.think(run.id, messages);
        messages.push(message);
        const calls = message.tool_calls ?? [];
        const words = message.content ? quoteModel(message.content) : "";

        if (calls.length === 0) {
          await ctx.emit({
            from: "model",
            to: "agent",
            label: "Done",
            say: "The model has its answer.",
            tone: "info",
            detail: { response: message },
          });
          await ctx.emit({
            from: "agent",
            to: "person",
            label: "Answer",
            say: words ? `The agent answers ${name}: "${words}"` : "The agent has nothing more to say.",
            tone: "ok",
          });
          return;
        }

        await ctx.emit({
          from: "model",
          to: "agent",
          label: calls.map((c) => `${c.function.name}()`).join(", "),
          say: `${words ? `The model: "${words}" ` : ""}It picks ${calls.map((c) => c.function.name).join(", then ")}.`,
          tone: "info",
          detail: { response: message },
        });

        for (const c of calls) {
          let args: Record<string, unknown> = {};
          try {
            args = c.function.arguments ? (JSON.parse(c.function.arguments) as Record<string, unknown>) : {};
          } catch {
            messages.push({ role: "tool", tool_call_id: c.id, content: "The arguments weren't valid JSON." });
            continue;
          }
          const res = await call(ctx, run, c.function.name, args, `The agent calls ${c.function.name}${argsSummary(args)} with the token.`);
          messages.push({ role: "tool", tool_call_id: c.id, content: toolResultForModel(res) });
        }
      }
      await ctx.emit({
        from: "agent",
        to: "agent",
        label: `Stopped after ${AI_MAX_ROUNDS} rounds`,
        say: `The Playground stops an agent after ${AI_MAX_ROUNDS} rounds with its model, so a confused model can't run on forever.`,
        tone: "setup",
      });
    },
  };
}
