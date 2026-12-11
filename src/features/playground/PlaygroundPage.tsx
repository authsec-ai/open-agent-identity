/**
 * `PlaygroundPage` — the workspace's sandbox. Every workspace gets one on
 * first sign-in: a Notes MCP server hosted by AuthSec, a "Notes Assistant"
 * app people sign in to, two test people (Sam, Alex) and a built-in agent
 * that walks the ID-JAG flow for real. Nothing here shows in Applications,
 * Users, counts or logs, and Reset puts it back how it started.
 */
import { useCallback, useEffect, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { toast } from "react-hot-toast";
import { ChevronDown, CircleHelp, RotateCcw } from "lucide-react";
import { useSearchParams } from "react-router-dom";

import {
  useApprovePlaygroundAgentMutation,
  useGetPlaygroundActivityQuery,
  useGetPlaygroundQuery,
  useRemovePlaygroundAgentMutation,
  useResetPlaygroundMutation,
  useSetPlaygroundAgentAccessMutation,
  useSetPlaygroundRoleMutation,
  useSetPlaygroundToolScopeMutation,
  type PlaygroundRole,
  type PlaygroundState,
} from "@/app/api/playgroundApi";
import { ConsolePage } from "@/components/console/ConsolePage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CodeBlock } from "@/components/ui/code-block";
import { CopyButton } from "@/components/ui/copy-button";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { Chat } from "./chat/NotesChatPage";
import { clearSavedChats, PLAYGROUND_RESET_EVENT } from "./chat/useNotesAgent";
import { resolveWorkspaceId } from "@/utils/workspace";
import { AgentRunPanel } from "./AgentRunPanel";
import { introSeen, markIntroSeen } from "./introSeen";
import { PlaygroundIntro } from "./PlaygroundIntro";
import { StoryPlayer } from "./StoryPlayer";
import { STORIES } from "./storyEngine";
import { connectSnippets } from "./connectSnippets";

function errorText(err: unknown): string {
  const data = (err as { data?: { error_description?: string; error?: string } })?.data;
  return data?.error_description || data?.error || "Something went wrong.";
}

const RISK_TONE: Record<string, string> = {
  low: "text-emerald-700",
  medium: "text-amber-700",
  high: "text-destructive",
};

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border bg-card p-4">
      <h2 className="text-base font-semibold">{title}</h2>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function SmallSelect({
  value,
  onChange,
  options,
  disabled,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  disabled?: boolean;
  label: string;
}) {
  return (
    <select
      aria-label={label}
      className="h-8 rounded-md border bg-background px-2 text-sm"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

function CastSection({ state }: { state: PlaygroundState }) {
  const [setRole, { isLoading }] = useSetPlaygroundRoleMutation();
  const roleOptions = [
    ...state.roles.map((r) => ({ value: r.name, label: `${r.name} · ${r.scopes.join(" ")}` })),
    { value: "none", label: "no access" },
  ];
  const change = async (person: "sam" | "alex", role: string) => {
    try {
      await setRole({ person, role: role as PlaygroundRole }).unwrap();
      toast.success("Role changed. Tokens issued before now stop working if they carry more than the new role.");
    } catch (err) {
      toast.error(errorText(err));
    }
  };
  return (
    <Section
      title="Who's here"
      hint="Two test people, a Notes server and an app. They live only in the Playground."
    >
      <div className="grid gap-3 md:grid-cols-2">
        {state.people.map((p) => (
          <div key={p.person} className="rounded-md border p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="font-medium">{p.name}</p>
              <SmallSelect
                label={`${p.name}'s role`}
                value={p.role}
                disabled={isLoading}
                onChange={(v) => change(p.person, v)}
                options={roleOptions}
              />
            </div>
            <div className="mt-2 space-y-1 text-sm">
              <div className="flex items-center gap-2">
                <span className="w-16 text-muted-foreground">Email</span>
                <span className="font-mono">{p.email}</span>
                <CopyButton text={p.email} variant="ghost" />
              </div>
              <div className="flex items-center gap-2">
                <span className="w-16 text-muted-foreground">Password</span>
                <span className="font-mono">{p.password}</span>
                <CopyButton text={p.password} variant="ghost" />
              </div>
            </div>
          </div>
        ))}
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Notes (MCP server)</p>
          <p className="mt-1 text-muted-foreground">The server agents call. Its tools need scopes.</p>
          <div className="mt-2 flex items-center gap-2">
            <span className="truncate font-mono text-xs">{state.notes_server.url}</span>
            <CopyButton text={state.notes_server.url} variant="ghost" />
          </div>
        </div>
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">{state.assistant.name} (app)</p>
          <p className="mt-1 text-muted-foreground">
            Where people sign in. The built-in agent, {state.agent.name}, belongs to this app.
          </p>
        </div>
      </div>
    </Section>
  );
}

function LeversSection({ state }: { state: PlaygroundState }) {
  const [setScope, { isLoading: savingScope }] = useSetPlaygroundToolScopeMutation();
  const [setAccess, { isLoading: savingAccess }] = useSetPlaygroundAgentAccessMutation();
  const scopeOptions = [
    ...state.scopes.map((s) => ({ value: s.scope, label: s.scope })),
    { value: "", label: "no scope (nobody)" },
  ];
  return (
    <Section title="Change the rules" hint="Change something, then run the agent again and see what it can do.">
      <div className="space-y-4">
        <div>
          <h3 className="text-sm font-medium">Scopes</h3>
          <ul className="mt-1 grid gap-1 text-sm md:grid-cols-3">
            {state.scopes.map((s) => (
              <li key={s.scope} className="rounded-md border p-2">
                <span className="font-mono">{s.scope}</span>{" "}
                <span className={cn("text-xs", RISK_TONE[s.risk])}>{s.risk} risk</span>
                <p className="text-xs text-muted-foreground">{s.description}</p>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-medium">Which scope each tool needs</h3>
          <ul className="mt-1 divide-y rounded-md border">
            {state.tools.map((t) => (
              <li key={t.name} className="flex flex-wrap items-center justify-between gap-2 p-2 text-sm">
                <div>
                  <span className="font-mono">{t.name}</span>
                  <span className="ml-2 text-muted-foreground">{t.description}</span>
                </div>
                <SmallSelect
                  label={`Scope for ${t.name}`}
                  value={(t.scopes ?? [])[0] ?? ""}
                  disabled={savingScope}
                  options={scopeOptions}
                  onChange={async (v) => {
                    try {
                      await setScope({ tool: t.name, scope: v }).unwrap();
                    } catch (err) {
                      toast.error(errorText(err));
                    }
                  }}
                />
              </li>
            ))}
          </ul>
        </div>

        <div className="flex items-start justify-between gap-4 rounded-md border p-3">
          <div className="text-sm">
            <h3 className="font-medium">Company rule: may {state.agent.name} reach Notes?</h3>
            <p className="text-muted-foreground">
              Turn it off and AuthSec refuses the ID-JAG (step 2). The person can't override it, and the Notes server
              never hears about it.
            </p>
          </div>
          <Switch
            checked={state.agent.allowed}
            disabled={savingAccess}
            aria-label="Allow the agent to reach Notes"
            onCheckedChange={async (v) => {
              try {
                await setAccess(v).unwrap();
              } catch (err) {
                toast.error(errorText(err));
              }
            }}
          />
        </div>
      </div>
    </Section>
  );
}

function ConnectSection({ state }: { state: PlaygroundState }) {
  const [approve] = useApprovePlaygroundAgentMutation();
  const [remove] = useRemovePlaygroundAgentMutation();
  const snippets = connectSnippets(state.notes_server.url);
  const [tab, setTab] = useState(snippets[0].key);
  const current = snippets.find((s) => s.key === tab) ?? snippets[0];
  const act = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (err) {
      toast.error(errorText(err));
    }
  };
  return (
    <Section
      title="Connect your own agent"
      hint="Point Claude Desktop, Cursor or VS Code at the Notes server. It signs a test person in, then waits for you to approve it here."
    >
      <div className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">Server URL</span>
        <span className="truncate font-mono">{state.notes_server.url}</span>
        <CopyButton text={state.notes_server.url} variant="ghost" />
      </div>
      <div className="mt-3 flex gap-1">
        {snippets.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => setTab(s.key)}
            className={cn(
              "rounded px-2.5 py-1 text-sm",
              tab === s.key ? "bg-muted font-medium" : "text-muted-foreground hover:bg-muted/60",
            )}
          >
            {s.label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">{current.hint}</p>
      <CodeBlock className="mt-2" code={current.code} language={current.language} title={current.file} />

      <h3 className="mt-4 text-sm font-medium">Agents that connected</h3>
      {state.connected_agents.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">None yet. Once yours connects, it shows here for approval.</p>
      ) : (
        <ul className="mt-1 divide-y rounded-md border">
          {state.connected_agents.map((a) => (
            <li key={a.client_id} className="flex flex-wrap items-center justify-between gap-2 p-2 text-sm">
              <div>
                <span className="font-medium">{a.name}</span>{" "}
                <Badge variant={a.status === "approved" ? "default" : "secondary"}>
                  {a.status === "approved" ? "Approved" : a.status === "pending_approval" ? "Waiting for you" : a.status}
                </Badge>
                <span className="ml-2 text-xs text-muted-foreground">
                  {formatDistanceToNow(new Date(a.registered_at), { addSuffix: true })}
                </span>
              </div>
              <div className="flex gap-2">
                {a.status !== "approved" && (
                  <Button size="sm" onClick={() => act(() => approve(a.client_id).unwrap())}>
                    Approve
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={() => act(() => remove(a.client_id).unwrap())}>
                  Remove
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function ActivitySection() {
  const { data } = useGetPlaygroundActivityQuery(undefined, { pollingInterval: 5000 });
  const calls = data?.calls ?? [];
  return (
    <Section title="What happened" hint="Every call to the Notes server, from any agent, allowed or refused, and why.">
      {calls.length === 0 ? (
        <p className="text-sm text-muted-foreground">No calls yet.</p>
      ) : (
        <ul className="max-h-96 divide-y overflow-auto rounded-md border">
          {calls.map((c) => (
            <li key={c.id} className="p-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={c.allowed ? "default" : "destructive"}>{c.allowed ? "Allowed" : `Refused ${c.http_status}`}</Badge>
                <span className="font-mono">{c.tool || c.method}</span>
                <span className="text-muted-foreground">
                  {c.client_name || "unknown agent"}
                  {c.person ? ` for ${c.person}` : ""}
                </span>
                <span className="ml-auto text-xs text-muted-foreground">
                  {formatDistanceToNow(new Date(c.at), { addSuffix: true })}
                </span>
              </div>
              {c.reason && <p className="mt-0.5 text-xs text-muted-foreground">{c.reason}</p>}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function NotesSection() {
  const { data } = useGetPlaygroundActivityQuery(undefined, { pollingInterval: 5000 });
  const notes = data?.notes ?? [];
  return (
    <Section title="Notes on the server" hint="What the tools read and write. Reset puts back the first two.">
      {notes.length === 0 ? (
        <p className="text-sm text-muted-foreground">No notes.</p>
      ) : (
        <ul className="grid max-h-96 gap-2 overflow-auto sm:grid-cols-2 lg:grid-cols-3">
          {notes.map((n) => (
            <li key={n.id} className="rounded-md border p-2 text-sm">
              <p className="font-medium">{n.title}</p>
              {n.body && <p className="line-clamp-3 whitespace-pre-line text-xs text-muted-foreground">{n.body}</p>}
              <p className="mt-0.5 text-xs text-muted-foreground">by {n.created_by || "AuthSec"}</p>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function ResetButton() {
  const [open, setOpen] = useState(false);
  const [reset, { isLoading }] = useResetPlaygroundMutation();
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <RotateCcw className="mr-1 size-4" /> Reset
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset the Playground?</DialogTitle>
            <DialogDescription>
              Everything goes back to how it started: new passwords for Sam and Alex, the first two notes, default roles
              and rules, and a new sample agent. The chat starts over. The sample MCP server stays in Applications, but
              the new agent has to be approved there again. Your other apps aren't touched.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={isLoading}
              onClick={async () => {
                try {
                  await reset().unwrap();
                  sessionStorage.removeItem("authsec.playground.run");
                  clearSavedChats();
                  window.dispatchEvent(new Event(PLAYGROUND_RESET_EVENT));
                  toast.success("Playground reset.");
                  setOpen(false);
                } catch (err) {
                  toast.error(errorText(err));
                }
              }}
            >
              {isLoading ? "Resetting…" : "Reset"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

const TABS = ["chat", "tour", "settings", "connect"] as const;
type Tab = (typeof TABS)[number];

export default function PlaygroundPage() {
  const { data: state, isLoading, error } = useGetPlaygroundQuery();
  const status = (error as { status?: number } | undefined)?.status;
  const workspaceId = resolveWorkspaceId() ?? "default";
  const [showIntro, setShowIntro] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  const [pendingStory, setPendingStory] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const tab: Tab = TABS.includes(params.get("tab") as Tab) ? (params.get("tab") as Tab) : "chat";
  const setTab = (t: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (t === "chat") next.delete("tab");
        else next.set("tab", t);
        return next;
      },
      { replace: true },
    );

  // First visit: the intro opens by itself once the Playground is ready.
  useEffect(() => {
    if (state && !introSeen(workspaceId)) setShowIntro(true);
  }, [state, workspaceId]);

  const clearPending = useCallback(() => setPendingStory(null), []);

  const closeIntro = () => {
    markIntroSeen(workspaceId);
    setShowIntro(false);
  };

  return (
    <ConsolePage
      title="Playground"
      description="A safe sandbox with a real Notes MCP server, two test people and an AI agent. Nothing here touches your real apps."
      actions={
        state ? (
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowIntro(true)}>
              <CircleHelp className="size-4" />
              How this works
            </Button>
            <ResetButton />
          </div>
        ) : undefined
      }
    >
      {isLoading && <p className="text-sm text-muted-foreground">Setting up your Playground…</p>}
      {error && (
        <div className="rounded-lg border p-4 text-sm">
          {status === 404 || status === 501 ? (
            <p>The Playground isn't turned on for this server. Tutorial mode has a simulated sample app you can try instead.</p>
          ) : (
            <p className="text-destructive">{errorText(error)}</p>
          )}
        </div>
      )}
      {state && (
        <div className="space-y-4">
          {showIntro && (
            <PlaygroundIntro
              onClose={closeIntro}
              onPlay={() => {
                closeIntro();
                setPendingStory(STORIES[0].key);
                setTab("tour");
              }}
              onChat={() => {
                closeIntro();
                setTab("chat");
              }}
            />
          )}
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList>
              <TabsTrigger value="chat">Chat</TabsTrigger>
              <TabsTrigger value="tour">Guided tour</TabsTrigger>
              <TabsTrigger value="settings">Settings</TabsTrigger>
              <TabsTrigger value="connect">Connect your agent</TabsTrigger>
            </TabsList>
            {/* Kept mounted so a reply that is still streaming isn't cut off
                when you look at another tab. */}
            <TabsContent value="chat" forceMount className="mt-4 data-[state=inactive]:hidden">
              <Chat state={state} />
            </TabsContent>
            <TabsContent value="tour" className="mt-4 space-y-4">
              <StoryPlayer state={state} autoPlay={pendingStory} onAutoPlayed={clearPending} />
              <section className="rounded-lg border bg-card">
                <button
                  type="button"
                  onClick={() => setShowSteps((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 p-4 text-left"
                >
                  <span>
                    <span className="block text-base font-semibold">Step by step</span>
                    <span className="block text-sm text-muted-foreground">
                      Prefer to drive? Sign in yourself and press each step's button, then call the tools you choose.
                    </span>
                  </span>
                  <ChevronDown className={cn("size-4 shrink-0 transition-transform", showSteps && "rotate-180")} />
                </button>
                {showSteps && (
                  <div className="border-t p-1">
                    <AgentRunPanel state={state} />
                  </div>
                )}
              </section>
            </TabsContent>
            <TabsContent value="settings" className="mt-4 space-y-4">
              <CastSection state={state} />
              <LeversSection state={state} />
              <NotesSection />
            </TabsContent>
            <TabsContent value="connect" className="mt-4 space-y-4">
              <ConnectSection state={state} />
              <ActivitySection />
            </TabsContent>
          </Tabs>
        </div>
      )}
    </ConsolePage>
  );
}
