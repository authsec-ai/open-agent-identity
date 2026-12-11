/**
 * The Playground's Chat tab: a chat with a real AI agent that works for Sam
 * or Alex on MCP servers (the built-in Notes server, and every MCP server in
 * Applications). The side panel lists the servers with what AuthSec checks
 * for each (the person's role, the company rule, the agent's approval) and
 * shows what AuthSec does meanwhile: sign-in, ID-JAG and access token per
 * server, and each tool call allowed or refused, and where.
 */
import { useEffect, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
import { toast } from "react-hot-toast";
import { formatDistanceToNowStrict } from "date-fns";
import {
  Bot,
  Check,
  ChevronRight,
  CircleDot,
  ExternalLink,
  Info,
  RefreshCw,
  Server,
  KeyRound,
  Loader2,
  LogIn,
  MessageSquarePlus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Square,
  User,
  Wrench,
  X,
} from "lucide-react";

import {
  useGetPlaygroundServersQuery,
  useSetPlaygroundServerAgentAccessMutation,
  useSetPlaygroundServerRoleMutation,
  type PlaygroundPersonKey,
  type PlaygroundServer,
  type PlaygroundState,
} from "@/app/api/playgroundApi";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CopyButton } from "@/components/ui/copy-button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { Markdown } from "./Markdown";
import { serverStatus, useNotesAgent, type ChatItem, type PanelEvent, type ServerStatus } from "./useNotesAgent";

const SUGGESTIONS = [
  "What can you do for me?",
  "What notes do I have?",
  "Write a note called Standup with three bullet points for today.",
  "Read my notes and save a one-line summary of them as a new note.",
  "Delete the Welcome note.",
];

type Agent = ReturnType<typeof useNotesAgent>;

function Json({ value }: { value: unknown }) {
  return (
    <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-all rounded bg-muted/60 p-2 font-mono text-[11px]">
      {typeof value === "string" ? value : JSON.stringify(value, null, 2)}
    </pre>
  );
}

// ── chat items ─────────────────────────────────────────────────────────────

function ToolCard({ item }: { item: Extract<ChatItem, { kind: "tool" }> }) {
  const [open, setOpen] = useState(false);
  const args = Object.entries(item.args)
    .map(([k, v]) => `${k}: ${typeof v === "string" ? JSON.stringify(v.length > 40 ? `${v.slice(0, 39)}…` : v) : JSON.stringify(v)}`)
    .join(", ");
  return (
    <div
      className={cn(
        "ml-9 rounded-md border text-sm",
        item.status === "refused" ? "border-destructive/40 bg-destructive/5" : "bg-muted/30",
      )}
    >
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-2 px-3 py-2 text-left">
        <Wrench className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate font-mono text-xs">
          {item.server && <span className="text-muted-foreground">{item.server} · </span>}
          {item.tool}({args})
        </span>
        {item.status === "running" && (
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <Loader2 className="size-3 animate-spin" /> via AuthSec
          </span>
        )}
        {item.status === "ok" && (
          <Badge variant="secondary" className="gap-1 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
            <Check className="size-3" /> Allowed
          </Badge>
        )}
        {item.status === "refused" && (
          <Badge variant="destructive" className="gap-1">
            <X className="size-3" /> Refused {item.http}
          </Badge>
        )}
        <ChevronRight className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
      </button>
      {item.status === "refused" && item.reason && <p className="px-3 pb-2 text-xs text-destructive">{item.reason}</p>}
      {open && (
        <div className="space-y-2 border-t px-3 py-2">
          {item.result && (
            <div>
              <p className="mb-1 text-[11px] font-medium text-muted-foreground">What {item.server ?? "the server"} returned</p>
              <Json value={item.result} />
            </div>
          )}
          {item.call && (
            <>
              <div>
                <p className="mb-1 text-[11px] font-medium text-muted-foreground">
                  Request (sent with the access token{item.call.token_scope ? `: ${item.call.token_scope}` : ""})
                </p>
                <Json value={item.call.request} />
              </div>
              {item.call.www_authenticate && (
                <div>
                  <p className="mb-1 text-[11px] font-medium text-muted-foreground">WWW-Authenticate</p>
                  <Json value={item.call.www_authenticate} />
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function ChatLine({ item, name }: { item: ChatItem; name: string }) {
  if (item.kind === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-primary px-3.5 py-2 text-sm text-primary-foreground">
          {item.text}
        </div>
      </div>
    );
  }
  if (item.kind === "assistant") {
    return (
      <div className="flex gap-2.5">
        <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Bot className="size-4" />
        </span>
        <div className="min-w-0 max-w-[85%] pt-1 text-sm leading-relaxed">
          {item.text ? <Markdown text={item.text} /> : item.streaming && <span className="text-muted-foreground">Thinking…</span>}
          {item.streaming && item.text && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-foreground/60 align-middle" />}
        </div>
      </div>
    );
  }
  if (item.kind === "tool") return <ToolCard item={item} />;
  return (
    <p className={cn("text-center text-xs", item.tone === "error" ? "text-destructive" : "text-muted-foreground")}>
      {item.text.replace("{name}", name)}
    </p>
  );
}

// ── side panel ─────────────────────────────────────────────────────────────

const EVENT_ICON: Record<PanelEvent["tone"], React.ReactNode> = {
  ok: <Check className="size-3.5 text-emerald-600" />,
  blocked: <ShieldAlert className="size-3.5 text-destructive" />,
  info: <Info className="size-3.5 text-muted-foreground" />,
  you: <CircleDot className="size-3.5 text-amber-600" />,
};

function EventRow({ e }: { e: PanelEvent }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="flex gap-2 animate-in fade-in duration-300">
      <span className="mt-0.5">{EVENT_ICON[e.tone]}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <p className={cn("text-xs font-medium", e.tone === "blocked" && "text-destructive")}>{e.title}</p>
          <time className="shrink-0 text-[10px] text-muted-foreground">
            {new Date(e.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
          </time>
        </div>
        {e.by && (
          <span className="mt-0.5 inline-block rounded bg-destructive/10 px-1.5 text-[10px] font-medium text-destructive">
            Refused by {e.by}
          </span>
        )}
        <p className="mt-0.5 text-xs text-muted-foreground">{e.say}</p>
        {e.detail != null && (
          <button type="button" onClick={() => setOpen((v) => !v)} className="text-[11px] text-primary hover:underline">
            {open ? "hide details" : "details"}
          </button>
        )}
        {open && <Json value={e.detail} />}
      </div>
    </li>
  );
}

const STATUS: Record<ServerStatus, { label: string; className: string }> = {
  none: { label: "not connected", className: "text-muted-foreground" },
  connecting: { label: "connecting…", className: "text-muted-foreground" },
  ready: { label: "connected", className: "text-emerald-700 dark:text-emerald-400" },
  pending: { label: "needs approval", className: "text-amber-700 dark:text-amber-400" },
  blocked: { label: "refused", className: "text-destructive" },
  failed: { label: "MCP failed", className: "text-destructive" },
};

/** The app's Connections tab, where an admin approves agents. */
const connectionsUrl = (server: PlaygroundServer) => `/applications/${server.id}/connections`;

/** In the chat: what to do while an app waits for an admin to approve the agent. */
function ApprovalGuide({ servers, agent }: { servers: PlaygroundServer[]; agent: Agent }) {
  const waiting = servers.filter((s) => serverStatus(agent.run, s.id) === "pending");
  if (waiting.length === 0) return null;
  return (
    <div className="mx-auto max-w-md space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
      {waiting.map((s) => (
        <div key={s.id}>
          <p className="font-medium">The agent is waiting for approval on {s.name}</p>
          <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-muted-foreground">
            <li>Open the Connections tab of {s.name} (it opens in a new tab).</li>
            <li>
              Under Access requests, find <span className="font-medium text-foreground">Sample agent · Playground</span> acting for the
              person, and choose Approve with role.
            </li>
            <li>Come back here. The agent carries on from the step it was waiting at.</li>
          </ol>
          <Button size="sm" className="mt-2" asChild>
            <a href={connectionsUrl(s)} target="_blank" rel="noreferrer">
              <ExternalLink className="size-4" /> Open Connections
            </a>
          </Button>
        </div>
      ))}
    </div>
  );
}

function ServerRow({ server, person, personName, agent }: { server: PlaygroundServer; person: PlaygroundPersonKey; personName: string; agent: Agent }) {
  const [setRole, { isLoading: savingRole }] = useSetPlaygroundServerRoleMutation();
  const [setAccess, { isLoading: savingAccess }] = useSetPlaygroundServerAgentAccessMutation();
  const status = agent.run ? serverStatus(agent.run, server.id) : "none";
  const rs = agent.run?.servers?.[server.id];
  const token = rs?.steps.token;
  const revoked = rs?.steps.revoke?.status === "done";
  const scopes = token?.status === "done" ? (token.scope ?? "").split(" ").filter(Boolean) : [];
  const roleId = server.people[person] ?? "none";
  const role = server.roles.find((r) => r.id === roleId);
  const used = agent.chosen.includes(server.id);

  const changeRole = async (id: string) => {
    try {
      await setRole({ server: server.id, person, roleId: id }).unwrap();
      const r = server.roles.find((x) => x.id === id);
      agent.log({
        title: r ? `You gave ${personName} the ${r.name} role on ${server.name}` : `You took ${personName}'s access to ${server.name} away`,
        say: "AuthSec turns off tokens issued under the old role. The agent's next call shows what happens.",
        tone: "you",
      });
    } catch {
      toast.error("Couldn't change the role.");
    }
  };
  const changeAccess = async (allowed: boolean) => {
    try {
      await setAccess({ server: server.id, allowed }).unwrap();
      agent.log({
        title: allowed ? `You allowed the agent on ${server.name}` : `You blocked the agent on ${server.name}`,
        say: allowed
          ? `The company rule lets the agent reach ${server.name} again.`
          : `The company rule now stops this agent reaching ${server.name}. AuthSec refuses it the next time it asks for a token.`,
        tone: "you",
      });
    } catch {
      toast.error("Couldn't change the company rule.");
    }
  };

  return (
    <li className="rounded-md border p-2 text-xs">
      <div className="flex items-center gap-1.5">
        <Server className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 truncate font-medium" title={server.mcp_url}>
          {server.name}
        </span>
        {server.built_in && (
          <Badge variant="secondary" className="h-4 px-1 text-[10px]">
            built in
          </Badge>
        )}
        {server.sample && (
          <Badge variant="secondary" className="h-4 px-1 text-[10px]">
            sample
          </Badge>
        )}
        <span className={cn("ml-auto shrink-0", used ? STATUS[status].className : "text-muted-foreground")}>
          {!used ? "not used" : revoked ? "token revoked" : STATUS[status].label}
          {used && status === "ready" && rs ? ` · ${rs.tools.length} tools` : ""}
        </span>
        <label className="flex shrink-0 cursor-pointer items-center gap-1 text-muted-foreground" title={`Let the assistant use ${server.name} for ${personName}`}>
          <Checkbox
            checked={used}
            disabled={!server.ready || agent.busy || agent.connection === "connecting" || agent.connection === "waiting"}
            onCheckedChange={(v) => void agent.chooseServer(server.id, v === true)}
            aria-label={`Let the assistant use ${server.name}`}
          />
          use
        </label>
      </div>
      {!used && server.ready ? (
        <p className="mt-1 text-muted-foreground">
          The assistant doesn't use {server.name} for {personName}. Tick <span className="font-medium">use</span> to let it
          {agent.run ? " (no new sign-in needed)." : "."}
        </p>
      ) : !server.ready ? (
        <p className="mt-1 text-muted-foreground">Still being set up in Applications.</p>
      ) : (
        <>
          <div className="mt-1.5 grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1">
            <span className="text-muted-foreground">{personName}'s role</span>
            <Select value={roleId} onValueChange={(v) => void changeRole(v)} disabled={savingRole}>
              <SelectTrigger size="sm" className="h-6 min-h-0 w-full py-0 text-xs">
                <SelectValue>{role ? role.name : "no access"}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {server.roles.map((r) => (
                  <SelectItem key={r.id} value={r.id} className="text-xs">
                    {r.name} · {r.scopes.join(" ")}
                  </SelectItem>
                ))}
                <SelectItem value="none" className="text-xs">
                  no access
                </SelectItem>
              </SelectContent>
            </Select>
            <span className="text-muted-foreground">Company rule</span>
            <span className="flex items-center gap-1.5">
              <Switch
                checked={server.agent_allowed}
                onCheckedChange={(v) => void changeAccess(v)}
                disabled={savingAccess}
                aria-label={`Allow the agent to reach ${server.name}`}
              />
              <span className={server.agent_allowed ? "" : "font-medium text-destructive"}>
                {server.agent_allowed ? "agent allowed" : "agent blocked"}
              </span>
            </span>
            <span className="text-muted-foreground">Approval</span>
            <span className={server.approval === "approved" ? "" : "text-amber-700 dark:text-amber-400"}>
              {server.approval === "approved"
                ? "agent approved"
                : server.approval === "none"
                  ? "agent not registered yet"
                  : server.approval === "revoked"
                    ? "approval revoked"
                    : "waiting for an admin"}
            </span>
            {scopes.length > 0 && !revoked && (
              <>
                <span className="text-muted-foreground">Token</span>
                <span className="flex flex-wrap gap-1">
                  {scopes.map((sc) => (
                    <code key={sc} className="rounded bg-muted px-1 font-mono text-[10px]">
                      {sc}
                    </code>
                  ))}
                </span>
              </>
            )}
          </div>
          {!server.built_in && (status === "pending" || server.approval === "pending_approval" || server.approval === "revoked") && (
            <Button size="sm" className="mt-1.5 h-6 w-full text-xs" asChild>
              <a href={connectionsUrl(server)} target="_blank" rel="noreferrer">
                <ExternalLink className="size-3.5" /> Approve in Connections
              </a>
            </Button>
          )}
          {agent.run && status !== "ready" && status !== "pending" && status !== "connecting" && server.approval !== "pending_approval" && (
            <Button size="sm" variant="outline" className="mt-1.5 h-6 w-full text-xs" disabled={agent.busy} onClick={() => void agent.retryServer(server.id)}>
              <RefreshCw className="size-3.5" /> {status === "none" ? "Connect" : "Try again"}
            </Button>
          )}
        </>
      )}
    </li>
  );
}

function AuthSecPanel({
  person,
  personName,
  servers,
  agent,
}: {
  person: PlaygroundPersonKey;
  personName: string;
  servers: PlaygroundServer[];
  agent: Agent;
}) {
  const run = agent.run;
  const anyToken = Object.values(run?.servers ?? {}).some((s) => s.has_token && s.steps.revoke?.status !== "done");
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [agent.events.length]);

  return (
    <aside className="flex min-h-0 flex-col rounded-lg border bg-card">
      <div className="border-b p-3">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <ShieldCheck className="size-4 text-primary" /> AuthSec, live
          <span className="ml-1 size-1.5 animate-pulse rounded-full bg-emerald-500" />
          {run?.expires_at && (
            <span className="ml-auto text-[11px] font-normal text-muted-foreground">
              sign-in ends in {formatDistanceToNowStrict(new Date(run.expires_at))}
            </span>
          )}
        </p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Every MCP server in Applications. Tick <span className="font-medium">use</span> for the ones the assistant may use; each gets its
          own token.
        </p>
        <ul className="mt-2 max-h-72 space-y-1.5 overflow-y-auto pr-0.5">
          {servers.map((s) => (
            <ServerRow key={s.id} server={s} person={person} personName={personName} agent={agent} />
          ))}
        </ul>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Button size="sm" variant="outline" className="h-7 text-xs" disabled={!anyToken || agent.busy} onClick={() => void agent.revoke()}>
            <KeyRound className="size-3.5" /> Revoke tokens
          </Button>
          <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={!run || agent.busy} onClick={agent.disconnect}>
            Disconnect
          </Button>
        </div>
      </div>
      <ol className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {agent.events.length === 0 && (
          <li className="text-xs text-muted-foreground">
            Everything AuthSec does for this chat shows here: the sign-in, then for each server the ID-JAG, the access token and the MCP
            handshake, and each tool call, allowed or refused.
          </li>
        )}
        {agent.events.map((e) => (
          <EventRow key={e.id} e={e} />
        ))}
        <li ref={end} />
      </ol>
    </aside>
  );
}

// ── connect ────────────────────────────────────────────────────────────────

function Credential({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-16 shrink-0 text-xs text-muted-foreground">{label}</span>
      <code className="min-w-0 flex-1 truncate rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{value}</code>
      <CopyButton text={value} label={`Copy ${label.toLowerCase()}`} />
    </div>
  );
}

function ConnectCard({
  name,
  email,
  password,
  servers,
  agent,
}: {
  name: string;
  email: string;
  password: string;
  servers: PlaygroundServer[];
  agent: Agent;
}) {
  const working = agent.connection === "connecting" || agent.connection === "waiting";
  return (
    <div className="mx-auto max-w-md rounded-lg border bg-background p-4 text-sm shadow-sm">
      <p className="flex items-center gap-2 font-semibold">
        <LogIn className="size-4 text-primary" /> Connect {name}'s apps
      </p>
      <p className="mt-1 text-muted-foreground">
        The assistant needs access to {name}'s MCP servers ({servers.map((s) => s.name).join(", ") || "none yet"}). It sends {name} to
        AuthSec's real sign-in, in a pop-up: sign in, then allow the assistant on the consent screen. The assistant never sees the
        password; it gets tokens from AuthSec instead.
      </p>
      <div className="mt-3 rounded-md border p-2.5">
        <p className="text-xs font-medium">Which MCP servers may the assistant use for {name}?</p>
        <ul className="mt-1.5 space-y-1">
          {servers.map((s) => (
            <li key={s.id}>
              <label className={cn("flex items-center gap-2 text-sm", s.ready ? "cursor-pointer" : "opacity-60")}>
                <Checkbox
                  checked={agent.chosen.includes(s.id)}
                  disabled={!s.ready || working || agent.connection === "waiting"}
                  onCheckedChange={(v) => void agent.chooseServer(s.id, v === true)}
                />
                <span>{s.name}</span>
                {!s.ready && <span className="text-xs text-muted-foreground">(still being set up)</span>}
              </label>
            </li>
          ))}
        </ul>
        <p className="mt-1.5 text-[11px] text-muted-foreground">
          {name} signs in once; the agent then gets a separate token only for the servers ticked here. You can change this later in the
          panel.
        </p>
      </div>
      <p className="mt-2 text-muted-foreground">
        After the password, AuthSec's <span className="font-medium text-foreground">consent screen</span> asks {name} what the assistant may
        do and for how long. Tick what to allow, pick a length, and press <span className="font-medium text-foreground">Allow selected</span>.
        The panel shows what {name} chose.
      </p>
      <div className="mt-3 space-y-1.5 rounded-md border bg-muted/30 p-2.5">
        <p className="text-xs font-medium">{name}'s test sign-in</p>
        <Credential label="Email" value={email} />
        <Credential label="Password" value={password} />
      </div>
      {agent.connection === "waiting" ? (
        <div className="mt-3 rounded-md border border-primary/30 bg-primary/5 p-2.5">
          <p>
            Sign in as {name} in the pop-up (its <span className="font-medium">Fill {name}'s test sign-in</span> button fills it in), then
            allow the assistant. This page carries on when you're done.
          </p>
          {agent.signInUrl && (
            <button type="button" onClick={agent.reopenSignIn} className="mt-1 inline-flex items-center gap-1 text-xs text-primary hover:underline">
              <ExternalLink className="size-3" /> Pop-up blocked or closed? Open it again
            </button>
          )}
        </div>
      ) : (
        <div className="mt-3 flex items-center gap-3">
          <Button onClick={() => void agent.connect(false)} disabled={working || agent.chosen.length === 0}>
            {working ? <Loader2 className="size-4 animate-spin" /> : <LogIn className="size-4" />}
            {working ? "Connecting…" : `Sign in as ${name}`}
          </Button>
          {agent.chosen.length === 0 && <span className="text-xs text-muted-foreground">Choose at least one server first.</span>}
        </div>
      )}
    </div>
  );
}

// ── page ───────────────────────────────────────────────────────────────────

const NO_SERVERS: PlaygroundServer[] = [];

export function Chat({ state }: { state: PlaygroundState }) {
  const [person, setPerson] = useState<PlaygroundPersonKey>("sam");
  const name = state.people.find((x) => x.person === person)?.name ?? person;
  // Servers come and go in Applications, and roles change on other pages.
  const { data } = useGetPlaygroundServersQuery(undefined, { pollingInterval: 10_000, refetchOnFocus: true });
  const servers = data?.servers ?? NO_SERVERS;
  const me = state.people.find((x) => x.person === person);
  const agent = useNotesAgent(person, name, servers, me ? { name, email: me.email, password: me.password } : undefined);
  // Waiting for an admin's approval isn't a refusal: the guide says what to do.
  const awaitingApproval = servers.some((s) => agent.chosen.includes(s.id) && serverStatus(agent.run, s.id) === "pending");
  const [text, setText] = useState("");
  const bottom = useRef<HTMLDivElement>(null);
  const ready = agent.connection === "ready";
  const lastText = agent.items.length ? JSON.stringify(agent.items[agent.items.length - 1]).length : 0;

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [agent.items.length, lastText]);

  const submit = (value = text) => {
    if (!value.trim() || !ready || agent.busy) return;
    setText("");
    void agent.send(value);
  };

  return (
    <div className="grid h-[calc(100vh-250px)] min-h-[560px] gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <section className="flex min-h-0 flex-col rounded-lg border bg-card">
        <header className="flex items-center gap-2 border-b px-3 py-2">
          <span className="flex size-8 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Bot className="size-4" />
          </span>
          <div className="mr-auto min-w-0" title={state.ai?.enabled ? `AI model: ${state.ai.model}` : undefined}>
            <p className="truncate text-sm font-semibold">Playground Assistant</p>
            <p className="truncate text-xs text-muted-foreground">
              {state.ai?.enabled ? "" : "AI agent not set up · "}
              {ready ? (
                <span className="text-emerald-700 dark:text-emerald-400">
                  connected as {name} ·{" "}
                  {servers.filter((s) => serverStatus(agent.run, s.id) === "ready").map((s) => s.name).join(", ")}
                </span>
              ) : agent.connection === "blocked" && awaitingApproval ? (
                <span className="text-amber-700 dark:text-amber-400">waiting for an admin's approval</span>
              ) : agent.connection === "blocked" ? (
                <span className="text-destructive">AuthSec refused the agent</span>
              ) : (
                "not connected"
              )}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1 rounded-md border p-0.5" aria-label="Chat as">
            {state.people.map((x) => (
              <button
                key={x.person}
                type="button"
                // Not while the servers connect; a sign-in still in its
                // window is cancelled by switching.
                disabled={agent.busy || agent.connection === "connecting"}
                onClick={() => setPerson(x.person)}
                className={cn(
                  "flex items-center gap-1 rounded px-2 py-1 text-xs",
                  person === x.person ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
                )}
              >
                <User className="size-3" />
                {x.name}
              </button>
            ))}
          </div>
          <Button
            size="sm"
            variant="ghost"
            className="shrink-0 px-2"
            onClick={agent.newChat}
            disabled={agent.busy || agent.items.length === 0}
            title="New chat"
            aria-label="New chat"
          >
            <MessageSquarePlus className="size-4" />
          </Button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {!state.ai?.enabled && (
            <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
              The AI agent isn't set up on this server. Add <code className="font-mono text-xs">PLAYGROUND_AI_API_KEY</code> (or{" "}
              <code className="font-mono text-xs">NVIDIA_API_KEY</code>) to its environment and restart it.
            </p>
          )}
          {agent.items.length === 0 && (
            <div className="flex gap-2.5">
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Bot className="size-4" />
              </span>
              <div className="pt-1 text-sm">
                <p>
                  Hi {name}. I'm the Playground Assistant, an AI agent. I work with the MCP servers you let me use, as far as AuthSec
                  allows.
                </p>
                <p className="mt-1 text-muted-foreground">
                  Your role on each server decides what I may do there. Watch the panel on the right to see what AuthSec lets through.
                </p>
              </div>
            </div>
          )}
          {agent.items.map((item) => (
            <ChatLine key={item.id} item={item} name={name} />
          ))}
          {(agent.connection === "none" || agent.connection === "connecting" || agent.connection === "waiting") && (
            <ConnectCard
              name={name}
              email={state.people.find((x) => x.person === person)?.email ?? ""}
              password={state.people.find((x) => x.person === person)?.password ?? ""}
              servers={servers}
              agent={agent}
            />
          )}
          {agent.run && <ApprovalGuide servers={servers} agent={agent} />}
          {agent.connection === "blocked" && !awaitingApproval && (
            <div className="mx-auto max-w-md rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
              <p className="font-medium text-destructive">AuthSec won't give the agent a token for any server.</p>
              <p className="mt-1 text-muted-foreground">
                The panel on the right says why for each one. Change it there (switch a company rule back on, give {name} a role, or approve
                the agent), then try again.
              </p>
              <Button size="sm" variant="outline" className="mt-2" onClick={() => void agent.retryToken()}>
                Try again
              </Button>
            </div>
          )}
          {ready && agent.items.length === 0 && (
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => submit(s)}
                  className="rounded-full border px-3 py-1 text-xs text-muted-foreground hover:bg-muted"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
          <div ref={bottom} />
        </div>

        <div className="border-t p-3">
          <div className="flex items-end gap-2">
            <Textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
              rows={1}
              maxLength={2000}
              disabled={!ready || !state.ai?.enabled}
              placeholder={
                ready
                  ? `Message the assistant as ${name}…`
                  : agent.connection === "blocked"
                    ? awaitingApproval
                      ? "Waiting for an admin to approve the agent"
                      : "AuthSec is refusing the agent: see the panel"
                    : `Connect ${name}'s apps to start`
              }
              className="max-h-40 min-h-[42px] resize-none"
            />
            {agent.busy ? (
              <Button variant="outline" onClick={agent.stop}>
                <Square className="size-4" /> Stop
              </Button>
            ) : (
              <Button onClick={() => submit()} disabled={!ready || !text.trim() || !state.ai?.enabled}>
                <Send className="size-4" /> Send
              </Button>
            )}
          </div>
          <p className="mt-1.5 text-[11px] text-muted-foreground">
            A real AI model{state.ai?.enabled ? ` (${state.ai.model})` : ""} picks the tools. Every call goes to its MCP server with
            that server's access token, issued by AuthSec.
          </p>
        </div>
      </section>

      <AuthSecPanel person={person} personName={name} servers={servers} agent={agent} />
    </div>
  );
}

/** The old /playground/chat address opens the Playground's Chat tab. */
export default function NotesChatPage() {
  return <Navigate to="/playground?tab=chat" replace />;
}
