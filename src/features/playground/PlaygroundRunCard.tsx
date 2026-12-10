import { useId, useState, type ReactNode } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, Circle, Loader2, LogIn, Play, RotateCcw, XCircle } from "lucide-react";
import { toast } from "react-hot-toast";
import {
  nextRunStep,
  playgroundErrorMessage,
  useCallPlaygroundToolMutation,
  useRunPlaygroundStepMutation,
  type PlaygroundPerson,
  type PlaygroundPersonId,
  type PlaygroundState,
  type RunStep,
  type RunStepName,
  type ToolCallResult,
} from "@/app/api/playgroundApi";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { usePlaygroundRun } from "./usePlaygroundRun";

const json = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v, null, 2));

export function Code({ value, className }: { value: unknown; className?: string }) {
  return (
    <pre className={cn("max-h-72 overflow-auto rounded-md bg-slate-950 p-3 font-mono text-[12px] leading-5 text-slate-100", className)}>
      {json(value)}
    </pre>
  );
}

export function StatusChip({ status }: { status?: number }) {
  if (!status) return null;
  const ok = status < 400;
  return (
    <span className={cn("rounded px-1.5 py-0.5 font-mono text-[12px] font-semibold", ok ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800")}>
      {status}
    </span>
  );
}

/** What one finished (or failed) step sent and got back. */
function StepDetail({ step }: { step: RunStep }) {
  return (
    <div className="space-y-3">
      {step.status === "failed" ? (
        <p className="rounded-md border border-red-200 bg-red-50 p-2 text-[13px] text-red-800">
          <span className="font-mono font-semibold">{step.error || "failed"}</span>
          {step.error_description ? `: ${step.error_description}` : null}
        </p>
      ) : null}
      {step.asked_scope || step.scope ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
          {step.asked_scope ? (
            <>
              <dt className="text-muted-foreground">Asked for</dt>
              <dd className="font-mono">{step.asked_scope}</dd>
            </>
          ) : null}
          {step.scope ? (
            <>
              <dt className="text-muted-foreground">Got</dt>
              <dd className="font-mono">{step.scope}</dd>
            </>
          ) : null}
          {step.dropped_scopes?.length ? (
            <>
              <dt className="text-muted-foreground">Dropped</dt>
              <dd className="font-mono text-red-700">{step.dropped_scopes.join(" ")}</dd>
            </>
          ) : null}
        </dl>
      ) : null}
      <div className="grid gap-2 lg:grid-cols-2">
        {step.request ? (
          <div className="space-y-1">
            <p className="flex items-center gap-2 text-[12px] text-muted-foreground">
              Request <StatusChip status={step.http_status} />
            </p>
            <Code value={step.request} />
          </div>
        ) : null}
        {step.claims ? (
          <div className="space-y-1">
            <p className="text-[12px] text-muted-foreground">
              Decoded token{step.token_preview ? <> · <span className="font-mono">{step.token_preview}</span></> : null}
            </p>
            <Code value={step.header ? { header: step.header, claims: step.claims } : step.claims} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

function CallResult({ call }: { call: ToolCallResult }) {
  return (
    <div className="space-y-2 rounded-lg border border-(--color-border-subtle) p-3">
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <StatusChip status={call.http_status} />
        <span className="font-mono font-medium">{call.tool}</span>
        <span className="text-muted-foreground">
          {call.token_sent ? (call.token_scope ? `token scope: ${call.token_scope}` : "token sent") : "no token sent"}
        </span>
      </div>
      {call.reason ? <p className="text-[13px] text-red-800">{call.reason}</p> : null}
      {call.www_authenticate ? (
        <p className="break-all font-mono text-[12px] text-muted-foreground">WWW-Authenticate: {call.www_authenticate}</p>
      ) : null}
      <div className="grid gap-2 lg:grid-cols-2">
        <Code value={call.request} />
        {call.response !== undefined ? <Code value={call.response} /> : <Code value="(empty body)" />}
      </div>
    </div>
  );
}

interface StepRowProps {
  n: number;
  title: string;
  help: ReactNode;
  state: "done" | "failed" | "next" | "later";
  detail?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}

function StepRow({ n, title, help, state, detail, action, children }: StepRowProps) {
  const [open, setOpen] = useState(false);
  const icon =
    state === "done" ? (
      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-(--color-success)" />
    ) : state === "failed" ? (
      <XCircle className="mt-0.5 size-4 shrink-0 text-(--color-danger)" />
    ) : (
      <Circle className={cn("mt-0.5 size-4 shrink-0", state === "next" ? "text-(--color-primary)" : "text-muted-foreground")} />
    );
  // A failed step opens on its own so the reason is right there.
  const expanded = detail ? open || state === "failed" : false;
  return (
    <li className="rounded-lg border border-(--color-border-subtle) bg-(color:--color-surface-raised)">
      <div className="flex items-start gap-3 p-3">
        {icon}
        <div className="min-w-0 flex-1">
          <button
            type="button"
            disabled={!detail}
            onClick={() => setOpen(!open)}
            className="flex items-center gap-1 text-left text-[13px] font-semibold text-foreground disabled:cursor-default"
          >
            {n}. {title}
            {detail ? expanded ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" /> : null}
          </button>
          <div className="mt-0.5 text-[12px] leading-[18px] text-muted-foreground">{help}</div>
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      {expanded ? <div className="border-t border-(--color-border-subtle) p-3">{detail}</div> : null}
      {children ? <div className="border-t border-(--color-border-subtle) p-3">{children}</div> : null}
    </li>
  );
}

const STEP_PATH: Record<Exclude<RunStepName, "sign_in">, "id-jag" | "token" | "revoke"> = {
  id_jag: "id-jag",
  token: "token",
  revoke: "revoke",
};

function toolArgFields(tool: string): { key: string; label: string; placeholder: string }[] {
  switch (tool) {
    case "get_note":
    case "delete_note":
      return [{ key: "id", label: "Note id", placeholder: "Copy an id from Notes below" }];
    case "create_note":
      return [
        { key: "title", label: "Title", placeholder: "Hello from the agent" },
        { key: "body", label: "Body", placeholder: "Written through AuthSec." },
      ];
    default:
      return [];
  }
}

/** Call any Notes tool with the run's token, as the agent would. */
function ToolCaller({ runId, playground, disabled }: { runId: string; playground: PlaygroundState; disabled: boolean }) {
  const [tool, setTool] = useState(playground.tools[0]?.name ?? "list_notes");
  const [args, setArgs] = useState<Record<string, string>>({});
  const [results, setResults] = useState<ToolCallResult[]>([]);
  const [call, { isLoading }] = useCallPlaygroundToolMutation();
  const idBase = useId();
  const fields = toolArgFields(tool);

  const submit = async () => {
    const payload: Record<string, unknown> = {};
    for (const f of fields) {
      const v = (args[f.key] ?? "").trim() || (f.key === "id" ? "" : f.placeholder);
      if (v) payload[f.key] = v;
    }
    try {
      const res = await call({ id: runId, tool, arguments: payload }).unwrap();
      setResults((prev) => [res.call, ...prev].slice(0, 10));
    } catch (err) {
      toast.error(playgroundErrorMessage(err));
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <Label htmlFor={`${idBase}-tool`} className="text-[12px]">
            Tool
          </Label>
          <Select value={tool} onValueChange={(v) => { setTool(v); setArgs({}); }}>
            <SelectTrigger id={`${idBase}-tool`} className="h-8 w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {playground.tools.map((t) => (
                <SelectItem key={t.name} value={t.name}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {fields.map((f) => (
          <div key={f.key} className="min-w-40 flex-1 space-y-1">
            <Label htmlFor={`${idBase}-${f.key}`} className="text-[12px]">
              {f.label}
            </Label>
            <Input
              id={`${idBase}-${f.key}`}
              className="h-8"
              value={args[f.key] ?? ""}
              placeholder={f.placeholder}
              onChange={(e) => setArgs((a) => ({ ...a, [f.key]: e.target.value }))}
            />
          </div>
        ))}
        <Button size="sm" className="text-white" onClick={submit} disabled={disabled || isLoading}>
          {isLoading ? <Loader2 className="icon-sm animate-spin" /> : <Play className="icon-sm" />} Call
        </Button>
      </div>
      {results.map((r, i) => (
        <CallResult key={`${r.called_at}-${i}`} call={r} />
      ))}
    </div>
  );
}

/**
 * The built-in agent's ID-JAG flow, one real step at a time: sign in to Notes
 * Assistant, get an ID-JAG for the Notes server, redeem it for an access token,
 * call tools, revoke.
 */
export function PlaygroundRunCard({ playground }: { playground: PlaygroundState }) {
  const [person, setPerson] = useState<PlaygroundPersonId>("sam");
  const { runId, run, starting, waiting, startRun, clearRun } = usePlaygroundRun();
  const [runStep, { isLoading: stepping, originalArgs }] = useRunPlaygroundStepMutation();

  const runPerson: PlaygroundPerson | undefined = playground.people.find((p) => p.person === (run?.person ?? person));
  const who = runPerson?.name ?? "the person";
  const next = run ? nextRunStep(run) : "sign_in";
  const hasToken = run?.steps.token?.status === "done";

  const stateOf = (s: RunStepName): StepRowProps["state"] => {
    const st = run?.steps[s];
    if (st?.status === "done") return "done";
    if (st?.status === "failed") return "failed";
    return next === s ? "next" : "later";
  };

  const doStep = async (s: Exclude<RunStepName, "sign_in">) => {
    if (!runId) return;
    try {
      const res = await runStep({ id: runId, step: STEP_PATH[s] }).unwrap();
      const st = res.run.steps[s];
      if (st?.status === "failed") toast.error(st.error_description || st.error || "The step failed");
    } catch (err) {
      toast.error(playgroundErrorMessage(err));
    }
  };

  const stepButton = (s: Exclude<RunStepName, "sign_in">, label: string) => {
    const state = stateOf(s);
    if (state === "later") return null;
    const busy = stepping && originalArgs?.step === STEP_PATH[s];
    return (
      <Button size="sm" variant={state === "next" || state === "failed" ? "default" : "outline"} className={state === "next" || state === "failed" ? "text-white" : undefined} onClick={() => doStep(s)} disabled={stepping}>
        {busy ? <Loader2 className="icon-sm animate-spin" /> : state === "done" ? <RotateCcw className="icon-sm" /> : <Play className="icon-sm" />}
        {state === "done" ? "Again" : label}
      </Button>
    );
  };

  const signIn = run?.steps.sign_in;
  const signInState = stateOf("sign_in");

  return (
    <section data-tour="playground-run" className="rounded-xl border border-(--color-primary-soft-strong) bg-(--color-primary-soft) p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-foreground">Run the agent</h2>
          <p className="mt-0.5 max-w-2xl text-[13px] text-muted-foreground">
            {playground.agent.name} acts for a test person. Each step calls AuthSec for real, and the Notes server checks every call.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {run ? (
            <Button size="sm" variant="outline" onClick={clearRun}>
              <RotateCcw className="icon-sm" /> New run
            </Button>
          ) : null}
        </div>
      </div>

      <ol className="mt-4 space-y-2">
        <StepRow
          n={1}
          title={`Sign in to ${playground.assistant.name}${run ? ` as ${who}` : ""}`}
          state={signInState}
          help={
            <>
              The agent sends the person to AuthSec to sign in to {playground.assistant.name} (authorization code + PKCE) and gets back an ID token.
              {!run || signInState !== "done" ? (
                <PersonCredentials people={playground.people} person={run?.person ?? person} />
              ) : null}
            </>
          }
          detail={signIn ? <StepDetail step={signIn} /> : undefined}
          action={
            run && signInState === "done" ? null : (
              <div className="flex items-center gap-2">
                {!run ? (
                  <Select value={person} onValueChange={(v) => setPerson(v as PlaygroundPersonId)}>
                    <SelectTrigger className="h-8 w-28">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {playground.people.map((p) => (
                        <SelectItem key={p.person} value={p.person}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : null}
                <Button size="sm" className="text-white" disabled={starting || waiting} onClick={() => startRun(run?.person ?? person)}>
                  {starting || waiting ? <Loader2 className="icon-sm animate-spin" /> : <LogIn className="icon-sm" />}
                  {waiting ? "Waiting for sign-in…" : signInState === "failed" ? "Try again" : "Sign in"}
                </Button>
              </div>
            )
          }
        />
        <StepRow
          n={2}
          title="Get an ID-JAG for the Notes server"
          state={stateOf("id_jag")}
          help={
            <>
              The agent trades {who}'s ID token for an ID-JAG aimed at the Notes server, with no second sign-in. The company rule decides whether
              this agent may get one ({playground.agent.allowed ? "allowed now" : "blocked now"}).
            </>
          }
          detail={run?.steps.id_jag ? <StepDetail step={run.steps.id_jag} /> : undefined}
          action={stepButton("id_jag", "Get ID-JAG")}
        />
        <StepRow
          n={3}
          title="Redeem it for an access token"
          state={stateOf("token")}
          help={<>AuthSec grants only the scopes {who}'s role allows; anything else the agent asked for is dropped.</>}
          detail={run?.steps.token ? <StepDetail step={run.steps.token} /> : undefined}
          action={stepButton("token", "Get token")}
        />
        <StepRow
          n={4}
          title="Call Notes tools"
          state={hasToken ? (run?.steps.revoke?.status === "done" ? "done" : "next") : "later"}
          help={<>Each tool needs the scope it is mapped to. Try one the role doesn't cover to see the 403, then change the role above and call again.</>}
        >
          {run && hasToken ? <ToolCaller runId={run.id} playground={playground} disabled={stepping} /> : null}
        </StepRow>
        <StepRow
          n={5}
          title="Revoke the token"
          state={stateOf("revoke")}
          help={<>After the revoke, call a tool again: the Notes server refuses the same token straight away.</>}
          detail={run?.steps.revoke ? <StepDetail step={run.steps.revoke} /> : undefined}
          action={hasToken ? stepButton("revoke", "Revoke") : null}
        />
      </ol>
      {run ? (
        <p className="mt-3 text-[12px] text-muted-foreground">
          Run for {who} · expires {new Date(run.expires_at).toLocaleTimeString()}
        </p>
      ) : null}
    </section>
  );
}

/** The test person's sign-in details, shown beside the sign-in step so the admin can type them in the popup. */
function PersonCredentials({ people, person }: { people: PlaygroundPerson[]; person: PlaygroundPersonId }) {
  const p = people.find((x) => x.person === person);
  if (!p) return null;
  return (
    <span className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-(--color-border-subtle) bg-(color:--color-surface-raised) px-2.5 py-1.5 text-[12px] text-foreground">
      <span>Sign in as {p.name}:</span>
      <span className="flex items-center gap-1">
        <span className="font-mono">{p.email}</span>
        <CopyButton text={p.email} variant="ghost" />
      </span>
      <span className="flex items-center gap-1">
        <span className="font-mono">{p.password}</span>
        <CopyButton text={p.password} variant="ghost" />
      </span>
    </span>
  );
}
