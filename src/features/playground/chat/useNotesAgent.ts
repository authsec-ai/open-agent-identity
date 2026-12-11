import { useCallback, useEffect, useRef, useState } from "react";
import { format, isToday } from "date-fns";

import {
  useCallPlaygroundServerToolMutation,
  useLazyGetPlaygroundRunQuery,
  usePlaygroundServerStepMutation,
  useStartPlaygroundRunMutation,
  type AIMessage,
  type PlaygroundPersonKey,
  type PlaygroundRun,
  type PlaygroundServer,
  type PlaygroundToolCall,
  type RunStep,
  type ServerStepKey,
} from "@/app/api/playgroundApi";
import { resolveWorkspaceId } from "@/utils/workspace";
import { explainRunError } from "../idjagSteps";
import { answerSignInRequests, type PlaygroundSignIn } from "../signInBridge";
import { toolResultForModel } from "../storyEngine";
import { ThinkError, streamThink } from "./streamThink";

/**
 * The Playground agent, in the browser. The person signs in once through
 * AuthSec; then, for each MCP server (Notes, and every MCP server in
 * Applications), the agent does what any agent does: registers with it,
 * trades the ID token for an ID-JAG and the ID-JAG for an access token for
 * that server, then opens an MCP session and asks for its tools. A real AI
 * model picks the tools; every call goes to its server with that server's
 * token. What AuthSec does is kept as a list of events for the side panel.
 */

export type ChatItem =
  | { id: string; kind: "user"; text: string }
  | { id: string; kind: "assistant"; text: string; streaming?: boolean }
  | {
      id: string;
      kind: "tool";
      tool: string;
      server?: string;
      args: Record<string, unknown>;
      status: "running" | "ok" | "refused";
      http?: number;
      reason?: string;
      result?: string;
      call?: PlaygroundToolCall;
    }
  | { id: string; kind: "notice"; text: string; tone: "info" | "error" };

export type EventTone = "ok" | "blocked" | "info" | "you";

export interface PanelEvent {
  id: string;
  at: string;
  title: string;
  say: string;
  tone: EventTone;
  /** Where a refusal happened: AuthSec, or "the <name> server". */
  by?: string;
  detail?: unknown;
}

export type Connection = "none" | "connecting" | "waiting" | "ready" | "blocked";

interface Saved {
  runId?: string;
  /** The MCP servers the person chose to let the assistant use. */
  chosen?: string[];
  items: ChatItem[];
  messages: AIMessage[];
  events: PanelEvent[];
}

const MAX_ROUNDS = 6;
const MAX_ITEMS = 200;

const storageKey = (person: string) => `authsec.playground.chat.${resolveWorkspaceId() ?? "default"}.${person}`;

/** Fired when the Playground is reset: an open chat starts over. */
export const PLAYGROUND_RESET_EVENT = "authsec:playground:reset";

/** Forgets every saved conversation of this workspace's Playground chat. */
export function clearSavedChats() {
  const prefix = `authsec.playground.chat.${resolveWorkspaceId() ?? "default"}.`;
  try {
    for (const k of Object.keys(sessionStorage)) if (k.startsWith(prefix)) sessionStorage.removeItem(k);
  } catch {
    /* nothing saved */
  }
}

function load(person: string): Saved {
  try {
    const raw = sessionStorage.getItem(storageKey(person));
    if (raw) return JSON.parse(raw) as Saved;
  } catch {
    /* start fresh */
  }
  return { items: [], messages: [], events: [] };
}

let seq = 0;
const nid = () => `${Date.now().toString(36)}-${(seq++).toString(36)}`;

/** Keeps the conversation inside the server's limits, dropping whole old turns. */
function trimForModel(messages: AIMessage[]): AIMessage[] {
  let m = messages;
  const size = (x: AIMessage[]) =>
    x.reduce((n, y) => n + y.content.length + (y.tool_calls ?? []).reduce((k, c) => k + c.function.arguments.length, 0), 0);
  while (m.length > 1 && (m.length > 36 || size(m) > 50_000)) {
    const next = m.findIndex((x, i) => i > 0 && x.role === "user");
    if (next < 0) break;
    m = m.slice(next);
  }
  return m;
}

/**
 * Gives every tool call of the model's last request a result. A run stopped
 * (or failed) part-way through leaves some unanswered, and the model's API
 * refuses a conversation like that.
 */
export function answerUnansweredCalls(messages: AIMessage[]): AIMessage[] {
  let at = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === "assistant" && messages[i].tool_calls?.length) {
      at = i;
      break;
    }
  }
  if (at < 0) return messages;
  const answered = new Set(messages.slice(at + 1).flatMap((m) => (m.role === "tool" && m.tool_call_id ? [m.tool_call_id] : [])));
  const missing = (messages[at].tool_calls ?? []).filter((c) => !answered.has(c.id));
  if (missing.length === 0) return messages;
  return [...messages, ...missing.map((c): AIMessage => ({ role: "tool", tool_call_id: c.id, content: "Not run: the user stopped the assistant before this call." }))];
}

function scopesOf(step?: RunStep): string {
  const s = (step?.scope ?? "").split(" ").filter((x) => x && !["openid", "profile"].includes(x));
  return s.length ? s.join(", ") : "nothing";
}

function errorText(err: unknown): string {
  const e = err as { status?: number | string; data?: { error_description?: string; error?: string }; message?: string };
  if (e?.status === "FETCH_ERROR") return "AuthSec isn't reachable. Check the server is running.";
  return e?.data?.error_description || e?.data?.error || e?.message || "Something went wrong.";
}

/** "1 hour", "2 days", "45 minutes": how long, as a person would say it. */
export function roughDuration(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000));
  const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  if (min < 55) return plural(min, "minute");
  const hours = Math.round(min / 60);
  if (hours < 24) return plural(hours, "hour");
  return plural(Math.round(hours / 24), "day");
}

export type ServerStatus = "none" | "connecting" | "ready" | "pending" | "blocked" | "failed";

/** Where the agent stands with one server, read from the run. */
export function serverStatus(run: PlaygroundRun | null, serverId: string): ServerStatus {
  const s = run?.servers?.[serverId];
  if (!s) return "none";
  const { id_jag: jag, token: tok, discover: disc } = s.steps;
  if (tok?.status === "failed" && tok.error === "access_pending") return "pending";
  if (jag?.status === "failed" || tok?.status === "failed") return "blocked";
  if (disc?.status === "failed") return "failed";
  if (s.has_token && disc?.status === "done") return "ready";
  return "connecting";
}

const anyReady = (run: PlaygroundRun | null) => Object.keys(run?.servers ?? {}).some((id) => serverStatus(run, id) === "ready");

export function useNotesAgent(
  person: PlaygroundPersonKey,
  personName: string,
  servers: PlaygroundServer[],
  testSignIn?: PlaygroundSignIn,
) {
  const [startRun] = useStartPlaygroundRunMutation();
  const [serverStep] = usePlaygroundServerStepMutation();
  const [callTool] = useCallPlaygroundServerToolMutation();
  const [getRun] = useLazyGetPlaygroundRunQuery();
  const serversRef = useRef(servers);
  serversRef.current = servers;
  // The login pop-up this chat opened, and the test sign-in it may ask for.
  const popupRef = useRef<Window | null>(null);
  const signInRef = useRef(testSignIn);
  signInRef.current = testSignIn;

  const [items, setItems] = useState<ChatItem[]>([]);
  const [events, setEvents] = useState<PanelEvent[]>([]);
  const [run, setRun] = useState<PlaygroundRun | null>(null);
  const [connection, setConnection] = useState<Connection>("none");
  const [signInUrl, setSignInUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [chosen, setChosenState] = useState<string[]>([]);
  const chosenRef = useRef<string[]>([]);
  const setChosen = (ids: string[]) => {
    chosenRef.current = ids;
    setChosenState(ids);
  };

  const messages = useRef<AIMessage[]>([]);
  const runRef = useRef<PlaygroundRun | null>(null);
  const abort = useRef<AbortController | null>(null);
  const loaded = useRef<string | null>(null);
  // Bumped when the person changes, on Reset and on Disconnect: a sign-in
  // still running for the old one stops instead of landing in this chat.
  const signInGen = useRef(0);
  // Bumped whenever the conversation is replaced (person, Reset, New chat):
  // an answer still arriving for the old one is dropped.
  const chatGen = useRef(0);

  const setRunBoth = (r: PlaygroundRun | null) => {
    runRef.current = r;
    setRun(r);
  };

  const addEvent = useCallback((e: Omit<PanelEvent, "id" | "at">) => {
    setEvents((prev) => [...prev, { ...e, id: nid(), at: new Date().toISOString() }].slice(-100));
  }, []);
  const addItem = useCallback((item: ChatItem) => {
    setItems((prev) => [...prev, item].slice(-MAX_ITEMS));
  }, []);
  const patchItem = useCallback((id: string, patch: Partial<ChatItem>) => {
    setItems((prev) => prev.map((x) => (x.id === id ? ({ ...x, ...patch } as ChatItem) : x)));
  }, []);

  // Load this person's conversation (kept for the browser session).
  useEffect(() => {
    abort.current?.abort();
    signInGen.current++;
    chatGen.current++;
    let cancelled = false;
    const saved = load(person);
    loaded.current = null;
    setItems(saved.items.map((x) => (x.kind === "assistant" ? { ...x, streaming: false } : x)));
    setEvents(saved.events);
    setChosen(saved.chosen ?? []);
    messages.current = saved.messages;
    setRunBoth(null);
    setConnection("none");
    setSignInUrl(null);
    setBusy(false);
    if (!saved.runId) {
      loaded.current = person;
      return;
    }
    void (async () => {
      try {
        const r = (await getRun(saved.runId!, false).unwrap()).run;
        if (cancelled) return;
        const live = new Date(r.expires_at).getTime() > Date.now() && r.steps.sign_in?.status === "done";
        if (live) {
          setRunBoth(r);
          setConnection(anyReady(r) ? "ready" : "blocked");
        }
      } catch {
        /* expired or gone: connect again */
      } finally {
        if (!cancelled) loaded.current = person;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [person, getRun]);

  // Reset: the people, tokens and runs are new, so the chat starts over.
  useEffect(() => {
    const onReset = () => {
      abort.current?.abort();
      signInGen.current++;
      chatGen.current++;
      messages.current = [];
      setItems([]);
      setEvents([]);
      setChosen([]);
      setRunBoth(null);
      setConnection("none");
      setSignInUrl(null);
      setBusy(false);
      loaded.current = person;
    };
    window.addEventListener(PLAYGROUND_RESET_EVENT, onReset);
    return () => window.removeEventListener(PLAYGROUND_RESET_EVENT, onReset);
  }, [person]);

  // Save it as it changes.
  useEffect(() => {
    if (loaded.current !== person) return;
    try {
      const saved: Saved = { runId: run?.id, chosen, items, messages: messages.current, events };
      sessionStorage.setItem(storageKey(person), JSON.stringify(saved));
    } catch {
      /* storage full: the chat still works */
    }
  }, [person, run, items, events, chosen]);

  const step = useCallback(
    async (runId: string, server: string, name: ServerStepKey) => {
      const r = (await serverStep({ id: runId, server, step: name }).unwrap()).run;
      setRunBoth(r);
      return r.servers?.[server]?.steps[name];
    },
    [serverStep],
  );

  /** ID token → ID-JAG → access token for one server. False if AuthSec refused. */
  const getToken = useCallback(
    async (runId: string, server: PlaygroundServer, why?: string): Promise<boolean> => {
      const name = server.name;
      if (why) addEvent({ title: `${name}: getting a new token`, say: why, tone: "info" });
      const j = await step(runId, server.id, "id_jag");
      if (j?.status !== "done") {
        const blocked = j?.error === "access_denied";
        addEvent({
          title: blocked ? `${name}: ID-JAG refused (company rule)` : `${name}: ID-JAG refused`,
          say: blocked
            ? `The company rule doesn't let this agent reach ${name}, so AuthSec won't issue an ID-JAG for it.`
            : explainRunError(j?.error, j?.error_description),
          tone: "blocked",
          by: "AuthSec",
          detail: j,
        });
        return false;
      }
      addEvent({
        title: `${name}: ID-JAG issued`,
        say: `AuthSec checked the company rule and issued an ID-JAG: a one-time pass naming ${personName}, the agent and ${name}.`,
        tone: "ok",
        detail: j.claims,
      });
      const t = await step(runId, server.id, "token");
      if (t?.status !== "done") {
        addEvent(
          t?.error === "access_pending"
            ? {
                title: `${name}: waiting for approval`,
                say: `The agent isn't approved for ${name} yet, so AuthSec won't give it a token and filed an access request. An admin approves it in ${name}'s Connections tab, as for any agent. The agent carries on as soon as it's approved.`,
                tone: "blocked",
                by: "AuthSec",
                detail: t,
              }
            : t?.error === "no_role"
              ? {
                  title: `${name}: ${personName} has no role there`,
                  say: `${t.error_description ?? ""} Pick a role for ${personName} beside ${name}: the agent carries on by itself.`.trim(),
                  tone: "blocked",
                  by: "AuthSec",
                  detail: t,
                }
              : { title: `${name}: token refused`, say: explainRunError(t?.error, t?.error_description), tone: "blocked", by: "AuthSec", detail: t },
        );
        return false;
      }
      const dropped = t.dropped_scopes ?? [];
      addEvent({
        title: `${name}: access token, ${scopesOf(t)}`,
        say: dropped.length
          ? `AuthSec checked ${personName}'s role on ${name} and left out ${dropped.join(", ")}. The token carries only ${scopesOf(t)}.`
          : `AuthSec checked ${personName}'s role on ${name}. The token carries ${scopesOf(t)}.`,
        tone: "ok",
        detail: t.claims,
      });
      return true;
    },
    [step, addEvent, personName],
  );

  /** Everything the agent does to start using one server. */
  const connectServer = useCallback(
    async (runId: string, server: PlaygroundServer): Promise<boolean> => {
      const name = server.name;
      if (!server.ready) {
        addEvent({ title: `${name}: skipped`, say: `${name} is still being set up in Applications.`, tone: "info" });
        return false;
      }
      if (server.approval !== "approved") {
        const reg = await step(runId, server.id, "register");
        if (reg?.status !== "done") {
          addEvent({ title: `${name}: couldn't register`, say: reg?.error_description || "The agent couldn't register.", tone: "blocked", detail: reg });
          return false;
        }
        if (reg.approval !== "approved") {
          addEvent({
            title: `${name}: agent registered`,
            say: `The agent registered with ${name}, as any agent does the first time it connects. A new registration waits for an admin to approve it.`,
            tone: "info",
          });
        }
      }
      if (!(await getToken(runId, server))) return false;
      const d = await step(runId, server.id, "discover");
      if (d?.status !== "done") {
        addEvent({
          title: `${name}: MCP handshake failed`,
          say: d?.error_description || `${name} didn't answer initialize and tools/list.`,
          tone: "blocked",
          by: `the ${name} server`,
          detail: d,
        });
        return false;
      }
      const tools = d.tools ?? [];
      addEvent({
        title: `${name}: ${tools.length} tool${tools.length === 1 ? "" : "s"}`,
        say: `With its token, the agent opened an MCP session (initialize) and asked what ${name} offers (tools/list): ${tools.join(", ") || "nothing"}.`,
        tone: "ok",
        detail: d,
      });
      return true;
    },
    [step, getToken, addEvent],
  );

  const connectAll = useCallback(
    async (runId: string, only?: (s: PlaygroundServer) => boolean) => {
      for (const server of serversRef.current) {
        if (only && !only(server)) continue;
        try {
          await connectServer(runId, server);
        } catch (err) {
          addEvent({ title: `${server.name}: couldn't connect`, say: errorText(err), tone: "blocked" });
        }
      }
      setConnection(anyReady(runRef.current) ? "ready" : "blocked");
    },
    [connectServer, addEvent],
  );

  /** Connects the agent: one sign-in, then each server. */
  const connect = useCallback(
    async (auto: boolean) => {
      const gen = ++signInGen.current;
      const stale = () => signInGen.current !== gen;
      setConnection("connecting");
      // Open the window now, from the click, so the browser allows it.
      const win = auto ? null : window.open("about:blank", "authsec-playground-signin", "popup,width=520,height=720");
      popupRef.current = win;
      try {
        addEvent({
          title: "Sign-in started",
          say: auto
            ? `The assistant sends ${personName} to AuthSec. In this demo AuthSec types ${personName}'s test password and allows the consent page.`
            : `The assistant sends ${personName} to AuthSec to sign in and allow it.`,
          tone: "info",
        });
        const started = await startRun({ person, auto }).unwrap();
        if (stale()) return;
        let r = started.run;
        if (!auto) {
          if (win) win.location.href = started.authorize_url;
          setSignInUrl(started.authorize_url);
          setConnection("waiting");
          const until = Date.now() + 5 * 60_000;
          while (!r.steps.sign_in && Date.now() < until) {
            await new Promise((res) => setTimeout(res, 1500));
            if (stale()) return;
            r = (await getRun(r.id, false).unwrap()).run;
          }
          if (stale()) return;
          setSignInUrl(null);
          setConnection("connecting");
        }
        setRunBoth(r);
        const s = r.steps.sign_in;
        if (s?.status !== "done") {
          addEvent({ title: "Sign-in didn't finish", say: s ? explainRunError(s.error, s.error_description) : "The sign-in window wasn't finished.", tone: "blocked", by: "AuthSec", detail: s });
          setConnection("none");
          return;
        }
        addEvent({
          title: `Signed in as ${personName}`,
          say: "AuthSec gave the agent an ID token: proof of who signed in. It doesn't open any MCP server by itself: the agent needs a token for each one.",
          tone: "ok",
          detail: s.claims,
        });
        const c = s.consent;
        if (c) {
          const until = c.until ? new Date(c.until) : null;
          const when = until ? (isToday(until) ? format(until, "HH:mm") : format(until, "d MMM, HH:mm")) : "";
          const what = (c.scopes ?? []).join(", ");
          addEvent(
            c.choice === "once"
              ? {
                  title: `${personName} allowed the assistant just this once`,
                  say: `On the consent screen ${personName} chose "Just this once": nothing is remembered, so the next sign-in asks again.`,
                  tone: "ok",
                  detail: c,
                }
              : c.choice === "earlier"
                ? {
                    title: `${personName} had already allowed the assistant`,
                    say: `${personName} allowed it earlier, until ${when}${what ? ` (${what})` : ""}, so AuthSec didn't show the consent screen again.`,
                    tone: "ok",
                    detail: c,
                  }
                : {
                    title: `${personName} allowed the assistant${until && c.time_limited ? ` for ${roughDuration(until.getTime() - Date.now())}` : ""}`,
                    say: c.time_limited
                      ? `On the consent screen ${personName} allowed ${what || "it"} until ${when}. Then the assistant loses access and has to ask again. ${personName} or an admin can end it sooner.`
                      : `On the consent screen ${personName} allowed ${what || "it"}; AuthSec remembers that until ${when}.`,
                    tone: "ok",
                    detail: c,
                  },
          );
        }
        // Only the servers the person chose: the rest stay out of reach.
        await connectAll(r.id, (sv) => chosenRef.current.includes(sv.id));
      } catch (err) {
        win?.close();
        if (stale()) return;
        setSignInUrl(null);
        addEvent({ title: "Couldn't connect", say: errorText(err), tone: "blocked" });
        setConnection("none");
      }
    },
    [startRun, getRun, connectAll, addEvent, person, personName],
  );

  /** One tool call through AuthSec; gets a new token once if it was turned off. */
  const runTool = useCallback(
    async (itemId: string, fn: string, args: Record<string, unknown>): Promise<string> => {
      const runId = runRef.current!.id;
      // Which server listed this tool, and its own name there.
      const entry = Object.entries(runRef.current?.servers ?? {})
        .map(([id, s]) => ({ id, s, t: s.tools.find((x) => x.fn === fn) }))
        .find((x) => x.t);
      const server = entry ? serversRef.current.find((x) => x.id === entry.id) : undefined;
      if (!entry?.t || !server) {
        const msg = `No connected server has a tool called ${fn}.`;
        patchItem(itemId, { status: "refused", reason: msg });
        return JSON.stringify({ refused: true, reason: msg });
      }
      const tool = entry.t.name;
      const name = server.name;
      const by = `the ${name} server`;
      patchItem(itemId, { tool, server: name });
      const call = () => callTool({ id: runId, server: server.id, tool, arguments: args }).unwrap();
      let res = (await call()).call;
      if (res.http_status === 401 && (res.www_authenticate ?? "").includes("invalid_token")) {
        addEvent({ title: `${name} · ${tool}: token turned off`, say: res.reason || "The token was turned off.", tone: "blocked", by });
        const ok = await getToken(runId, server, "A real agent asks again: it trades the ID token for a fresh ID-JAG and token. AuthSec checks everything again.");
        if (ok) res = (await call()).call;
        else {
          // The new token was refused: that, not the old token, is why.
          const st = runRef.current?.servers?.[server.id]?.steps;
          const j = st?.id_jag;
          const t = st?.token;
          const why =
            j?.status === "failed" && j.error === "access_denied"
              ? `The company rule now blocks this agent from ${name}, so AuthSec refused it a new token.`
              : `AuthSec refused the agent a new token: ${explainRunError((t ?? j)?.error, (t ?? j)?.error_description)}`;
          res = { ...res, reason: `${res.reason ? `${res.reason} ` : ""}${why}` };
        }
      } else if (res.http_status === 403 && (res.www_authenticate ?? "").includes("insufficient_scope")) {
        // MCP "step-up": the server names the scope it needs; the agent asks
        // AuthSec once for a fresh token, in case the person's access grew.
        const needs = (res.www_authenticate ?? "").match(/scope="([^"]+)"/)?.[1];
        if (needs) {
          addEvent({
            title: `${name} · ${tool} needs ${needs}`,
            say: `The token doesn't carry ${needs}. A real agent asks AuthSec once for a fresh token (MCP "step-up"), in case ${personName}'s access changed.`,
            tone: "info",
          });
          const ok = await getToken(runId, server);
          const now = (runRef.current?.servers?.[server.id]?.steps.token?.scope ?? "").split(" ");
          if (ok && needs.split(" ").every((x) => now.includes(x))) {
            res = (await call()).call;
          } else if (ok) {
            addEvent({
              title: `Still no ${needs}`,
              say: `AuthSec checked ${personName}'s role on ${name} again and still won't grant ${needs}. The call stays refused.`,
              tone: "blocked",
              by: "AuthSec",
            });
          }
        }
      }
      res = { ...res, server: name };
      const rpc = res.response as { error?: { message?: string }; result?: { isError?: boolean } } | undefined;
      const ok = res.http_status === 200 && !rpc?.error;
      const forModel = toolResultForModel(res);
      patchItem(itemId, {
        status: ok ? "ok" : "refused",
        http: res.http_status,
        reason: ok ? undefined : res.reason || rpc?.error?.message || "Refused.",
        result: ok ? forModel : undefined,
        call: res,
      });
      addEvent(
        ok
          ? { title: `${name} · ${tool}: allowed`, say: `${name} checked the token (${scopesOf({ scope: res.token_scope } as RunStep)}) and ran ${tool}.`, tone: "ok", detail: res }
          : {
              title: `${name} · ${tool}: refused (${res.http_status})`,
              say: res.reason || rpc?.error?.message || `${name} refused the call.`,
              tone: "blocked",
              by,
              detail: res,
            },
      );
      return forModel;
    },
    [callTool, getToken, addEvent, patchItem, personName],
  );

  const send = useCallback(
    async (text: string) => {
      const prompt = text.trim();
      if (!prompt || busy || !runRef.current) return;
      setBusy(true);
      const ctrl = new AbortController();
      abort.current = ctrl;
      const chat = chatGen.current;
      const replaced = () => chatGen.current !== chat;
      addItem({ id: nid(), kind: "user", text: prompt });
      messages.current = [...messages.current, { role: "user", content: prompt }];
      try {
        for (let round = 0; round < MAX_ROUNDS; round++) {
          const itemId = nid();
          addItem({ id: itemId, kind: "assistant", text: "", streaming: true });
          let streamed = "";
          const { message } = await streamThink(
            runRef.current!.id,
            trimForModel(messages.current),
            (t) => {
              streamed += t;
              patchItem(itemId, { text: streamed });
            },
            ctrl.signal,
          );
          messages.current = [...messages.current, message];
          const calls = message.tool_calls ?? [];
          if (message.content || calls.length === 0) {
            patchItem(itemId, { text: message.content || streamed || "(no answer)", streaming: false });
          } else {
            setItems((prev) => prev.filter((x) => x.id !== itemId));
          }
          if (calls.length === 0) return;

          for (const c of calls) {
            if (ctrl.signal.aborted) throw new DOMException("stopped", "AbortError");
            let args: Record<string, unknown> = {};
            try {
              args = c.function.arguments ? (JSON.parse(c.function.arguments) as Record<string, unknown>) : {};
            } catch {
              messages.current = [...messages.current, { role: "tool", tool_call_id: c.id, content: "The arguments weren't valid JSON." }];
              continue;
            }
            const toolItem = nid();
            addItem({ id: toolItem, kind: "tool", tool: c.function.name, args, status: "running" });
            const result = await runTool(toolItem, c.function.name, args);
            if (replaced()) return;
            messages.current = [...messages.current, { role: "tool", tool_call_id: c.id, content: result }];
          }
        }
        addItem({ id: nid(), kind: "notice", tone: "info", text: `Stopped after ${MAX_ROUNDS} rounds with the model, so a confused model can't run on forever.` });
      } catch (err) {
        setItems((prev) => prev.map((x) => (x.kind === "assistant" && x.streaming ? { ...x, streaming: false, text: x.text || "(stopped)" } : x)));
        if ((err as Error).name === "AbortError") {
          addItem({ id: nid(), kind: "notice", tone: "info", text: "Stopped." });
        } else {
          const e = err as ThinkError;
          if (e.status === 410 || e.status === 404) {
            setRunBoth(null);
            setConnection("none");
            addItem({ id: nid(), kind: "notice", tone: "error", text: "This connection has expired. Connect again to carry on." });
          } else {
            addItem({ id: nid(), kind: "notice", tone: "error", text: errorText(err) });
          }
        }
        // Keep the conversation valid: every tool call needs a result, or
        // the model's API refuses every later message.
        if (!replaced()) messages.current = answerUnansweredCalls(messages.current);
      } finally {
        setBusy(false);
        abort.current = null;
      }
    },
    [busy, addItem, patchItem, runTool],
  );

  const stop = useCallback(() => abort.current?.abort(), []);

  const newChat = useCallback(() => {
    abort.current?.abort();
    chatGen.current++;
    messages.current = [];
    setItems([]);
  }, []);

  /** Revokes the agent's token for every server it holds one for. */
  const revoke = useCallback(async () => {
    const r = runRef.current;
    if (!r) return;
    const held = Object.entries(r.servers ?? {}).filter(([, s]) => s.has_token);
    try {
      for (const [id] of held) await step(r.id, id, "revoke");
      addEvent({
        title: "You revoked the tokens",
        say: `The agent's access tokens (${held.map(([, s]) => s.name).join(", ") || "none"}) are cancelled. Its next call is refused; a real agent then asks AuthSec for a new one, which AuthSec checks again.`,
        tone: "you",
      });
    } catch (err) {
      addEvent({ title: "Couldn't revoke", say: errorText(err), tone: "blocked" });
    }
  }, [step, addEvent]);

  const disconnect = useCallback(() => {
    abort.current?.abort();
    signInGen.current++;
    setRunBoth(null);
    setConnection("none");
    addEvent({ title: "Disconnected", say: "The assistant forgot its tokens. Connect again to carry on.", tone: "info" });
  }, [addEvent]);

  /** After a refusal (say, the company rule was off): try the servers that aren't working. */
  const retryToken = useCallback(async () => {
    const r = runRef.current;
    if (!r) return;
    setConnection("connecting");
    addEvent({ title: "Trying again", say: "The agent asks AuthSec again, with the same sign-in, for each server it can't use yet.", tone: "info" });
    await connectAll(r.id, (s) => chosenRef.current.includes(s.id) && serverStatus(runRef.current, s.id) !== "ready");
  }, [connectAll, addEvent]);

  /** Connects (or reconnects) one server, for example one added in Applications. */
  const retryServer = useCallback(
    async (serverId: string) => {
      const r = runRef.current;
      if (!r) return;
      await connectAll(r.id, (s) => s.id === serverId);
    },
    [connectAll],
  );

  // The login pop-up asks this page for the test sign-in (its "Fill" button).
  useEffect(() => {
    if (connection !== "waiting") return;
    return answerSignInRequests(
      () => popupRef.current,
      () => signInRef.current ?? null,
    );
  }, [connection]);

  /**
   * Which MCP servers the assistant may use for this person. Before signing
   * in it only marks the choice; once signed in, adding a server connects it
   * (no new sign-in) and removing one revokes its token and drops its tools.
   */
  const chooseServer = useCallback(
    async (serverId: string, use: boolean) => {
      const server = serversRef.current.find((s) => s.id === serverId);
      const name = server?.name ?? "that server";
      const next = use ? [...new Set([...chosenRef.current, serverId])] : chosenRef.current.filter((x) => x !== serverId);
      setChosen(next);
      const r = runRef.current;
      if (!r) return;
      if (use) {
        addEvent({
          title: `You let the assistant use ${name}`,
          say: `With the same sign-in, the agent now asks AuthSec for access to ${name}.`,
          tone: "you",
        });
        await connectAll(r.id, (s) => s.id === serverId);
        return;
      }
      try {
        if (r.servers?.[serverId]) {
          const v = (await serverStep({ id: r.id, server: serverId, step: "forget" }).unwrap()).run;
          setRunBoth(v);
        }
        addEvent({
          title: `You stopped the assistant using ${name}`,
          say: `Its token for ${name} is revoked and its tools are gone: the assistant can't reach ${name} any more.`,
          tone: "you",
        });
        setConnection(anyReady(runRef.current) ? "ready" : "blocked");
      } catch (err) {
        addEvent({ title: `Couldn't stop using ${name}`, say: errorText(err), tone: "blocked" });
      }
    },
    [serverStep, connectAll, addEvent],
  );

  /** Opens the login pop-up again (it was blocked or closed). */
  const reopenSignIn = useCallback(() => {
    if (!signInUrl) return;
    popupRef.current = window.open(signInUrl, "authsec-playground-signin", "popup,width=520,height=720");
  }, [signInUrl]);

  // Carry on by itself when what held a server up is fixed elsewhere: the
  // agent was approved in the app's Connections tab, or the person got a
  // role there. (The server list refreshes on focus and every few seconds.)
  const resuming = useRef(new Set<string>());
  useEffect(() => {
    const r = runRef.current;
    if (!r || busy || connection === "connecting" || connection === "waiting") return;
    for (const server of servers) {
      if (resuming.current.has(server.id) || !chosenRef.current.includes(server.id)) continue;
      const tok = r.servers?.[server.id]?.steps.token;
      const approved = server.approval === "approved" && tok?.error === "access_pending";
      const gotRole = (server.people[person] ?? "none") !== "none" && tok?.error === "no_role";
      if (!approved && !gotRole) continue;
      resuming.current.add(server.id);
      addEvent(
        approved
          ? {
              title: `The agent was approved for ${server.name}`,
              say: "An admin approved it in the app's Connections tab. The agent asks AuthSec again from the step it was waiting at.",
              tone: "you",
            }
          : {
              title: `${personName} now has a role on ${server.name}`,
              say: "The agent asks AuthSec again from the step it was waiting at.",
              tone: "you",
            },
      );
      void connectAll(r.id, (s) => s.id === server.id).finally(() => resuming.current.delete(server.id));
    }
  }, [servers, busy, connection, person, personName, connectAll, addEvent]);

  return {
    items,
    events,
    run,
    connection,
    signInUrl,
    busy,
    connect,
    retryToken,
    retryServer,
    reopenSignIn,
    chosen,
    chooseServer,
    send,
    stop,
    newChat,
    revoke,
    disconnect,
    log: addEvent,
  };
}
