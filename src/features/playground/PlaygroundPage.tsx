import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Check, FlaskConical, Loader2, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "react-hot-toast";
import {
  isPlaygroundUnavailable,
  playgroundErrorMessage,
  useApprovePlaygroundAgentMutation,
  useGetPlaygroundActivityQuery,
  useGetPlaygroundQuery,
  useRemovePlaygroundAgentMutation,
  useResetPlaygroundMutation,
  useSetPlaygroundAgentAccessMutation,
  useSetPlaygroundRoleMutation,
  useSetPlaygroundToolScopeMutation,
  type PlaygroundRoleName,
  type PlaygroundState,
} from "@/app/api/playgroundApi";
import { ConsolePage } from "@/components/console/ConsolePage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useTutorialMode } from "@/hooks/useTutorialMode";
import { cn } from "@/lib/utils";
import { PlaygroundRunCard, StatusChip } from "./PlaygroundRunCard";

const NO_SCOPE = "__none__";

function Card({ title, description, actions, children, className }: { title: string; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-xl border border-(--color-border-subtle) bg-(color:--color-surface-raised) p-4", className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-foreground">{title}</h2>
          {description ? <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p> : null}
        </div>
        {actions}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

const RISK_CLASS: Record<string, string> = {
  low: "bg-emerald-100 text-emerald-800",
  medium: "bg-amber-100 text-amber-800",
  high: "bg-red-100 text-red-800",
};

function ScopeTag({ scope, risk }: { scope: string; risk?: string }) {
  return <span className={cn("rounded px-1.5 py-0.5 font-mono text-[11px]", risk ? RISK_CLASS[risk] : "bg-slate-100 text-slate-700")}>{scope}</span>;
}

/** Sam and Alex, and the Notes role each holds. A change applies on the very next tool call. */
function PeopleCard({ pg }: { pg: PlaygroundState }) {
  const [setRole, { isLoading, originalArgs }] = useSetPlaygroundRoleMutation();
  const risk = (s: string) => pg.scopes.find((x) => x.scope === s)?.risk;
  const scopesOf = (role: string) => pg.roles.find((r) => r.name === role)?.scopes ?? [];

  const change = async (person: PlaygroundState["people"][number], role: PlaygroundRoleName) => {
    try {
      await setRole({ person: person.person, role }).unwrap();
      toast.success(`${person.name} is now ${role === "none" ? "without a role" : role}`);
    } catch (err) {
      toast.error(playgroundErrorMessage(err));
    }
  };

  return (
    <Card title="People and roles" description="Two test people. AuthSec re-checks the role every time a token is used, so a change shows on the next call.">
      <ul className="space-y-2">
        {pg.people.map((p) => (
          <li key={p.person} className="flex flex-wrap items-center gap-3 rounded-lg border border-(--color-border-subtle) p-3">
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold">{p.name}</p>
              <p className="flex items-center gap-1 font-mono text-[12px] text-muted-foreground">
                {p.email} <CopyButton text={p.email} variant="ghost" />
              </p>
              <div className="mt-1 flex flex-wrap gap-1">
                {scopesOf(p.role).length ? scopesOf(p.role).map((s) => <ScopeTag key={s} scope={s} risk={risk(s)} />) : <span className="text-[12px] text-muted-foreground">No scopes</span>}
              </div>
            </div>
            <Select value={p.role} onValueChange={(v) => change(p, v as PlaygroundRoleName)} disabled={isLoading && originalArgs?.person === p.person}>
              <SelectTrigger className="h-8 w-32" aria-label={`${p.name}'s role`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {pg.roles.map((r) => (
                  <SelectItem key={r.name} value={r.name} className="capitalize">
                    {r.name}
                  </SelectItem>
                ))}
                <SelectItem value="none">No role</SelectItem>
              </SelectContent>
            </Select>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Which scope each Notes tool needs. "None" blocks the tool for everyone. */
function ToolsCard({ pg }: { pg: PlaygroundState }) {
  const [setScope, { isLoading, originalArgs }] = useSetPlaygroundToolScopeMutation();

  const change = async (tool: string, value: string) => {
    const scope = value === NO_SCOPE ? "" : value;
    try {
      await setScope({ tool, scope }).unwrap();
      toast.success(scope ? `${tool} now needs ${scope}` : `${tool} is now blocked for everyone`);
    } catch (err) {
      toast.error(playgroundErrorMessage(err));
    }
  };

  return (
    <Card title="Tools and scopes" description="Each Notes tool needs one scope. Remap one and the Notes server enforces it on the next call.">
      <ul className="divide-y divide-(--color-border-subtle)">
        {pg.tools.map((t) => {
          const current = t.scopes?.[0] ?? NO_SCOPE;
          return (
            <li key={t.name} className="flex flex-wrap items-center gap-3 py-2.5 first:pt-0 last:pb-0">
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold">
                  {t.title} <span className="font-mono text-[12px] font-normal text-muted-foreground">{t.name}</span>
                </p>
                <p className="text-[12px] text-muted-foreground">
                  {t.description}
                  {current !== t.default_scope ? <span className="ml-1 text-amber-700">(default: {t.default_scope})</span> : null}
                </p>
              </div>
              <Select value={current} onValueChange={(v) => change(t.name, v)} disabled={isLoading && originalArgs?.tool === t.name}>
                <SelectTrigger className="h-8 w-40 font-mono text-[12px]" aria-label={`Scope for ${t.name}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {pg.scopes.map((s) => (
                    <SelectItem key={s.scope} value={s.scope} className="font-mono text-[12px]">
                      {s.scope}
                    </SelectItem>
                  ))}
                  <SelectItem value={NO_SCOPE}>None (blocked)</SelectItem>
                </SelectContent>
              </Select>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** The company rule: an issuance brokering policy saying whether the agent may get ID-JAGs for Notes. */
function CompanyRuleCard({ pg }: { pg: PlaygroundState }) {
  const [setAccess, { isLoading }] = useSetPlaygroundAgentAccessMutation();
  const toggle = async (allowed: boolean) => {
    try {
      await setAccess(allowed).unwrap();
      toast.success(allowed ? `${pg.agent.name} may get ID-JAGs for Notes` : `${pg.agent.name} is blocked from Notes`);
    } catch (err) {
      toast.error(playgroundErrorMessage(err));
    }
  };
  return (
    <Card title="Company rule" description="The rule a company admin sets on which agent may reach which app. Blocked, the ID-JAG step fails even for a signed-in person.">
      <label className="flex items-center justify-between gap-3 rounded-lg border border-(--color-border-subtle) p-3">
        <span className="text-[13px]">
          Let <span className="font-semibold">{pg.agent.name}</span> get ID-JAGs for the Notes server
        </span>
        <Switch checked={pg.agent.allowed} onCheckedChange={toggle} disabled={isLoading} />
      </label>
    </Card>
  );
}

/** The Notes server's address for an outside MCP client, and the clients that have asked for access. */
function ConnectCard({ pg }: { pg: PlaygroundState }) {
  const [approve, { isLoading: approving }] = useApprovePlaygroundAgentMutation();
  const [remove, { isLoading: removing }] = useRemovePlaygroundAgentMutation();
  const agents = pg.connected_agents ?? [];
  const act = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn();
      toast.success(done);
    } catch (err) {
      toast.error(playgroundErrorMessage(err));
    }
  };
  return (
    <Card title="Connect your own MCP client" description="Point Claude, Cursor or MCP Inspector at the Notes server. It finds AuthSec on its own; approve it here, then sign in as Sam or Alex.">
      <dl className="space-y-2 text-[13px]">
        <div>
          <dt className="text-[12px] text-muted-foreground">Server URL</dt>
          <dd className="flex items-center gap-1 break-all font-mono">
            {pg.notes_server.url} <CopyButton text={pg.notes_server.url} variant="ghost" />
          </dd>
        </div>
        <div>
          <dt className="text-[12px] text-muted-foreground">Protected resource metadata</dt>
          <dd className="flex items-center gap-1 break-all font-mono text-[12px]">
            {pg.notes_server.metadata_url} <CopyButton text={pg.notes_server.metadata_url} variant="ghost" />
          </dd>
        </div>
      </dl>
      <div className="mt-3">
        <p className="text-[12px] font-medium text-muted-foreground">Clients that asked for access</p>
        {agents.length ? (
          <ul className="mt-1 divide-y divide-(--color-border-subtle)">
            {agents.map((a) => (
              <li key={a.client_id} className="flex flex-wrap items-center gap-2 py-2">
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium">{a.name}</p>
                  <p className="font-mono text-[11px] text-muted-foreground">{a.client_id}</p>
                </div>
                <Badge variant="outline" className="capitalize">
                  {a.status}
                </Badge>
                {a.status !== "approved" ? (
                  <Button size="sm" variant="outline" disabled={approving} onClick={() => act(() => approve(a.client_id).unwrap(), `${a.name} approved`)}>
                    <Check className="icon-sm" /> Approve
                  </Button>
                ) : null}
                <Button size="sm" variant="ghost" aria-label={`Remove ${a.name}`} disabled={removing} onClick={() => act(() => remove(a.client_id).unwrap(), `${a.name} removed`)}>
                  <Trash2 className="icon-sm" />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-[13px] text-muted-foreground">None yet. Connect a client to the URL above and it shows up here.</p>
        )}
      </div>
    </Card>
  );
}

/** Every call the Notes server took, allowed or refused, and the notes it holds. Refreshes every few seconds. */
function ActivityCard() {
  const { data, isFetching, refetch } = useGetPlaygroundActivityQuery(undefined, { pollingInterval: 5000, skipPollingIfUnfocused: true });
  const calls = data?.calls ?? [];
  const notes = data?.notes ?? [];
  return (
    <Card
      title="What the Notes server saw"
      description="Each call it received, and whether AuthSec let it through."
      actions={
        <Button size="sm" variant="ghost" onClick={() => refetch()} disabled={isFetching}>
          {isFetching ? <Loader2 className="icon-sm animate-spin" /> : <RotateCcw className="icon-sm" />} Refresh
        </Button>
      }
    >
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="overflow-x-auto">
          {calls.length ? (
            <table className="w-full text-left text-[13px]">
              <thead className="text-[12px] text-muted-foreground">
                <tr>
                  <th className="py-1.5 pr-3 font-medium">When</th>
                  <th className="py-1.5 pr-3 font-medium">Who</th>
                  <th className="py-1.5 pr-3 font-medium">Tool</th>
                  <th className="py-1.5 pr-3 font-medium">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-(--color-border-subtle)">
                {calls.map((c) => (
                  <tr key={c.id} className="align-top">
                    <td className="py-2 pr-3 whitespace-nowrap text-muted-foreground">{new Date(c.at).toLocaleTimeString()}</td>
                    <td className="py-2 pr-3">
                      <span className="font-medium">{c.client_name || c.client_id || "Unknown client"}</span>
                      {c.person ? <span className="text-muted-foreground"> for {c.person}</span> : null}
                    </td>
                    <td className="py-2 pr-3 font-mono text-[12px]">{c.tool || c.method}</td>
                    <td className="py-2 pr-3">
                      <span className="flex items-center gap-1.5">
                        <StatusChip status={c.http_status} />
                        <span className={c.allowed ? "text-emerald-700" : "text-red-700"}>{c.allowed ? "Allowed" : "Refused"}</span>
                      </span>
                      {c.reason ? <p className="mt-0.5 text-[12px] text-muted-foreground">{c.reason}</p> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-[13px] text-muted-foreground">No calls yet. Run the agent above, or connect your own client.</p>
          )}
        </div>
        <div>
          <p className="text-[12px] font-medium text-muted-foreground">Notes ({notes.length})</p>
          <ul className="mt-1 max-h-80 space-y-1.5 overflow-auto">
            {notes.map((n) => (
              <li key={n.id} className="rounded-md border border-(--color-border-subtle) p-2">
                <p className="text-[13px] font-medium">{n.title}</p>
                {n.body ? <p className="text-[12px] text-muted-foreground">{n.body}</p> : null}
                <p className="mt-0.5 flex items-center gap-1 font-mono text-[11px] text-muted-foreground">
                  {n.id} <CopyButton text={n.id} variant="ghost" />
                </p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Card>
  );
}

function ResetButton() {
  const [open, setOpen] = useState(false);
  const [reset, { isLoading }] = useResetPlaygroundMutation();
  const confirm = async () => {
    try {
      await reset().unwrap();
      toast.success("Playground reset to how it started");
      setOpen(false);
    } catch (err) {
      toast.error(playgroundErrorMessage(err));
    }
  };
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <RotateCcw className="icon-sm" /> Reset playground
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent data-cr className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reset the Playground?</DialogTitle>
            <DialogDescription>
              Roles, tool scopes, the company rule, notes, runs and activity go back to how they started. New passwords are issued for Sam and Alex.
              Nothing outside the Playground changes.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button className="text-white" onClick={confirm} disabled={isLoading}>
              {isLoading ? <Loader2 className="icon-sm animate-spin" /> : <RotateCcw className="icon-sm" />} Reset
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Notice({ title, children, tone = "info" }: { title: string; children: ReactNode; tone?: "info" | "warn" }) {
  return (
    <div className={cn("flex gap-3 rounded-xl border p-4 text-[13px]", tone === "warn" ? "border-amber-300 bg-amber-50 text-amber-900" : "border-(--color-border-subtle) bg-(color:--color-surface-raised)")}>
      {tone === "warn" ? <AlertTriangle className="mt-0.5 size-4 shrink-0" /> : <FlaskConical className="mt-0.5 size-4 shrink-0 text-(--color-primary)" />}
      <div>
        <p className="font-semibold">{title}</p>
        <div className="mt-0.5">{children}</div>
      </div>
    </div>
  );
}

export default function PlaygroundPage() {
  const tutorial = useTutorialMode();
  const { data: pg, error, isLoading } = useGetPlaygroundQuery(undefined, { skip: tutorial });

  const description = "Try ID-JAG end to end against a real MCP server hosted by AuthSec. Nothing here touches your own apps or people.";

  if (tutorial) {
    return (
      <ConsolePage title="Playground" description={description}>
        <Notice title="The Playground runs against your real workspace">
          Turn Tutorial mode off to use it. In Tutorial mode, the <span className="font-medium">Test app</span> in the top bar gives you the same tour with sample data.
        </Notice>
      </ConsolePage>
    );
  }

  if (isLoading) {
    return (
      <ConsolePage title="Playground" description={description}>
        <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Setting up your Playground…
        </div>
      </ConsolePage>
    );
  }

  if (error || !pg) {
    return (
      <ConsolePage title="Playground" description={description}>
        {isPlaygroundUnavailable(error) ? (
          <Notice title="The Playground isn't switched on for this server">
            Ask your AuthSec operator to set PLAYGROUND_ENABLED. Until then, <Link to="/applications" className="font-medium text-(--color-primary) hover:underline">Provision test app</Link> in the
            top bar opens a sample in Tutorial mode.
          </Notice>
        ) : (
          <Notice title="The Playground couldn't load" tone="warn">
            {playgroundErrorMessage(error)}
          </Notice>
        )}
      </ConsolePage>
    );
  }

  return (
    <ConsolePage title="Playground" description={description} actions={<ResetButton />}>
      {!pg.id_jag_ready ? (
        <Notice title="ID-JAG isn't switched on for this server" tone="warn">
          Runs will stop at the ID-JAG step. The server needs XAA_NATIVE_SEALER, XAA_ISSUANCE and XAA_REDEMPTION set to true.
        </Notice>
      ) : null}
      <PlaygroundRunCard playground={pg} />
      <div className="grid gap-4 xl:grid-cols-2">
        <PeopleCard pg={pg} />
        <ToolsCard pg={pg} />
        <CompanyRuleCard pg={pg} />
        <ConnectCard pg={pg} />
      </div>
      <ActivityCard />
    </ConsolePage>
  );
}
