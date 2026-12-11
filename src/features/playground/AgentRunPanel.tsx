import { useEffect, useMemo, useState } from "react";
import { toast } from "react-hot-toast";
import { CheckCircle2, CircleDashed, ExternalLink, Loader2, XCircle } from "lucide-react";

import {
  useCallPlaygroundToolMutation,
  useGetPlaygroundRunQuery,
  usePlaygroundRunStepMutation,
  useStartPlaygroundRunMutation,
  type PlaygroundPersonKey,
  type PlaygroundState,
  type PlaygroundToolCall,
  type RunStep,
} from "@/app/api/playgroundApi";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ID_JAG_STEPS, explainRunError } from "./idjagSteps";

const RUN_KEY = "authsec.playground.run";

function errorText(err: unknown): string {
  const data = (err as { data?: { error_description?: string; error?: string } })?.data;
  return data?.error_description || data?.error || "Something went wrong.";
}

function StepIcon({ step, busy }: { step?: RunStep; busy?: boolean }) {
  if (busy) return <Loader2 className="size-4 animate-spin text-muted-foreground" />;
  if (!step) return <CircleDashed className="size-4 text-muted-foreground" />;
  if (step.status === "done") return <CheckCircle2 className="size-4 text-emerald-600" />;
  return <XCircle className="size-4 text-destructive" />;
}

function Claims({ claims, pick }: { claims?: Record<string, unknown>; pick: string[] }) {
  if (!claims) return null;
  const rows = pick.filter((k) => claims[k] !== undefined);
  if (rows.length === 0) return null;
  return (
    <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 rounded-md bg-muted/50 p-2 font-mono text-xs">
      {rows.map((k) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="break-all">{typeof claims[k] === "object" ? JSON.stringify(claims[k]) : String(claims[k])}</dd>
        </div>
      ))}
    </dl>
  );
}

function StepResult({ step, claimKeys }: { step?: RunStep; claimKeys: string[] }) {
  if (!step) return null;
  if (step.status === "failed") {
    return (
      <p className="mt-2 rounded-md border border-destructive/30 bg-destructive/5 p-2 text-sm text-destructive">
        {step.http_status ? `HTTP ${step.http_status} · ` : ""}
        {explainRunError(step.error, step.error_description)}
      </p>
    );
  }
  return (
    <div className="mt-2 text-sm">
      {step.token_preview && <p className="font-mono text-xs text-muted-foreground">{step.token_preview}</p>}
      {step.scope !== undefined && (
        <p className="mt-1">
          Scopes granted: <span className="font-mono">{step.scope || "(none)"}</span>
          {step.dropped_scopes && step.dropped_scopes.length > 0 && (
            <span className="text-muted-foreground">
              {" "}
              · dropped by role: <span className="font-mono">{step.dropped_scopes.join(" ")}</span>
            </span>
          )}
        </p>
      )}
      <Claims claims={step.claims} pick={claimKeys} />
    </div>
  );
}

export function AgentRunPanel({ state }: { state: PlaygroundState }) {
  const [person, setPerson] = useState<PlaygroundPersonKey>("sam");
  const [runId, setRunId] = useState<string | null>(() => sessionStorage.getItem(RUN_KEY));
  const [waiting, setWaiting] = useState(false);
  const [authURL, setAuthURL] = useState<string | null>(null);
  const [calls, setCalls] = useState<PlaygroundToolCall[]>([]);
  const [noteId, setNoteId] = useState("");
  const [newTitle, setNewTitle] = useState("Written by the agent");

  const { data, refetch, error: runError } = useGetPlaygroundRunQuery(runId ?? "", {
    skip: !runId,
    pollingInterval: waiting ? 2000 : 0,
  });
  // The query can keep its last result after runId is cleared: use it only
  // while it is still the current run.
  const run = runId && data?.run?.id === runId ? data.run : undefined;
  const [startRun, { isLoading: starting }] = useStartPlaygroundRunMutation();
  const [runStep, { isLoading: stepping, originalArgs: stepArgs }] = usePlaygroundRunStepMutation();
  const [callTool, { isLoading: calling }] = useCallPlaygroundToolMutation();

  // A run that has gone (expired, or the Playground was reset) starts over.
  useEffect(() => {
    if (runError && (runError as { status?: number }).status && [404, 410].includes((runError as { status: number }).status)) {
      sessionStorage.removeItem(RUN_KEY);
      setRunId(null);
    }
  }, [runError]);

  useEffect(() => {
    if (run) setPerson(run.person);
  }, [run]);

  // A run belongs to one person. Picking someone else starts them afresh
  // rather than showing the other person's tokens under their name.
  const pickPerson = (next: PlaygroundPersonKey) => {
    if (next === person) return;
    if (run && run.person !== next) {
      sessionStorage.removeItem(RUN_KEY);
      setRunId(null);
      setCalls([]);
      setAuthURL(null);
    }
    setPerson(next);
  };

  // The sign-in window tells us when it's done.
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === "authsec-playground-run") {
        setWaiting(false);
        setAuthURL(null);
        refetch();
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [refetch]);

  useEffect(() => {
    if (waiting && run?.steps.sign_in) {
      setWaiting(false);
      setAuthURL(null);
    }
  }, [waiting, run]);

  const notes = state.notes;
  useEffect(() => {
    if (!noteId && notes.length > 0) setNoteId(notes[0].id);
    if (noteId && !notes.some((n) => n.id === noteId)) setNoteId(notes[0]?.id ?? "");
  }, [notes, noteId]);

  const personInfo = state.people.find((p) => p.person === person);
  const signedIn = run?.steps.sign_in?.status === "done";
  const hasJag = run?.steps.id_jag?.status === "done" && !(run?.steps.token);
  const hasToken = !!run?.has_token && run?.steps.token?.status === "done";
  const revoked = run?.steps.revoke?.status === "done";

  const begin = async () => {
    try {
      const res = await startRun({ person }).unwrap();
      sessionStorage.setItem(RUN_KEY, res.run.id);
      setRunId(res.run.id);
      setCalls([]);
      setAuthURL(res.authorize_url);
      setWaiting(true);
      const win = window.open(res.authorize_url, "authsec-playground-signin", "width=520,height=720");
      if (!win) toast("Your browser blocked the sign-in window. Use the link below.");
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  const step = async (s: "id-jag" | "token" | "revoke") => {
    if (!runId) return;
    try {
      await runStep({ id: runId, step: s }).unwrap();
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  const call = async (tool: string, args?: Record<string, unknown>) => {
    if (!runId) return;
    try {
      const res = await callTool({ id: runId, tool, arguments: args }).unwrap();
      setCalls((prev) => [res.call, ...prev].slice(0, 8));
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  const toolArgs = (name: string): Record<string, unknown> | undefined => {
    if (name === "get_note" || name === "delete_note") return { id: noteId };
    if (name === "create_note") return { title: newTitle, body: `Created by ${state.agent.name} for ${personInfo?.name}.` };
    return undefined;
  };

  const busy = (s: string) => stepping && stepArgs?.step === s;
  const stepState = useMemo(
    () => ({
      sign_in: run?.steps.sign_in,
      id_jag: run?.steps.id_jag,
      token: run?.steps.token,
      revoke: run?.steps.revoke,
    }),
    [run],
  );

  return (
    <section className="rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Run the agent: ID-JAG, step by step</h2>
          <p className="text-sm text-muted-foreground">
            {state.agent.name} works for one person at a time. Pick who, then walk the flow.
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-md border p-0.5">
          {state.people.map((p) => (
            <button
              key={p.person}
              type="button"
              onClick={() => pickPerson(p.person)}
              disabled={waiting}
              className={cn(
                "rounded px-3 py-1 text-sm",
                person === p.person ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
              )}
            >
              {p.name} <span className="opacity-75">({p.role})</span>
            </button>
          ))}
        </div>
      </div>

      {!state.id_jag_ready && (
        <p className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/5 p-2 text-sm">
          ID-JAG is off on this server (XAA_NATIVE_SEALER, XAA_ISSUANCE and XAA_REDEMPTION). Steps 2 and 3 will fail
          until it's on.
        </p>
      )}

      <ol className="mt-4 space-y-3">
        {ID_JAG_STEPS.map((s) => {
          const done = s.key === "call" ? calls.length > 0 : stepState[s.key]?.status === "done";
          return (
            <li key={s.key} className={cn("rounded-md border p-3", done && "border-emerald-600/30")}>
              <div className="flex items-start gap-2">
                <div className="mt-0.5">
                  {s.key === "call" ? (
                    <StepIcon busy={calling} step={calls.length ? { status: "done", at: "" } : undefined} />
                  ) : (
                    <StepIcon
                      step={stepState[s.key]}
                      busy={
                        (s.key === "sign_in" && (starting || waiting)) ||
                        (s.key === "id_jag" && busy("id-jag")) ||
                        busy(s.key)
                      }
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-medium">{s.title}</h3>
                  <p className="mt-0.5 text-sm text-muted-foreground">{s.what}</p>
                  <p className="mt-1 text-sm">
                    <span className="font-medium">Why: </span>
                    {s.why}
                  </p>

                  {s.key === "sign_in" && (
                    <>
                      {personInfo && (
                        <p className="mt-2 text-xs text-muted-foreground">
                          Sign in as <span className="font-mono">{personInfo.email}</span> with password{" "}
                          <span className="font-mono">{personInfo.password}</span>
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <Button size="sm" onClick={begin} disabled={starting}>
                          {signedIn ? "Start over" : `Sign in as ${personInfo?.name ?? ""}`}
                        </Button>
                        {waiting && authURL && (
                          <a
                            href={authURL}
                            target="authsec-playground-signin"
                            className="inline-flex items-center gap-1 text-sm underline"
                          >
                            Open the sign-in window <ExternalLink className="size-3" />
                          </a>
                        )}
                      </div>
                      <StepResult step={stepState.sign_in} claimKeys={["sub", "email", "aud", "iss", "exp"]} />
                    </>
                  )}

                  {s.key === "id_jag" && (
                    <>
                      <Button className="mt-2" size="sm" variant="outline" disabled={!signedIn || stepping} onClick={() => step("id-jag")}>
                        {s.action}
                      </Button>
                      {!state.agent.allowed && (
                        <p className="mt-1 text-xs text-amber-700">The company rule currently blocks this agent.</p>
                      )}
                      <StepResult
                        step={stepState.id_jag}
                        claimKeys={["typ", "sub", "client_id", "aud", "resource", "scope", "exp"]}
                      />
                    </>
                  )}

                  {s.key === "token" && (
                    <>
                      <Button className="mt-2" size="sm" variant="outline" disabled={!hasJag || stepping} onClick={() => step("token")}>
                        {s.action}
                      </Button>
                      {signedIn && run?.steps.token && run.steps.id_jag && (
                        <p className="mt-1 text-xs text-muted-foreground">An ID-JAG works once. Get a new one to get a new token.</p>
                      )}
                      <StepResult step={stepState.token} claimKeys={["sub", "client_id", "aud", "scope", "exp"]} />
                    </>
                  )}

                  {s.key === "call" && (
                    <>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {state.tools.map((t) => (
                          <Button
                            key={t.name}
                            size="sm"
                            variant="outline"
                            disabled={!hasToken || calling || ((t.name === "get_note" || t.name === "delete_note") && !noteId)}
                            onClick={() => call(t.name, toolArgs(t.name))}
                          >
                            {t.name}
                            <Badge variant="secondary" className="ml-1 font-mono">
                              {(t.scopes ?? []).join(" ") || "no scope"}
                            </Badge>
                          </Button>
                        ))}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <label className="flex items-center gap-1">
                          Note
                          <select
                            className="h-7 rounded border bg-background px-1 text-xs"
                            value={noteId}
                            onChange={(e) => setNoteId(e.target.value)}
                          >
                            {notes.map((n) => (
                              <option key={n.id} value={n.id}>
                                {n.title}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex items-center gap-1">
                          New note title
                          <Input className="h-7 w-48 text-xs" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
                        </label>
                      </div>
                      {calls.length > 0 && (
                        <ul className="mt-2 space-y-1.5">
                          {calls.map((c) => (
                            <ToolCallRow key={c.called_at + c.tool} call={c} />
                          ))}
                        </ul>
                      )}
                    </>
                  )}

                  {s.key === "revoke" && (
                    <>
                      <Button
                        className="mt-2"
                        size="sm"
                        variant="outline"
                        disabled={!hasToken || revoked || stepping}
                        onClick={() => step("revoke")}
                      >
                        {s.action}
                      </Button>
                      {revoked && (
                        <p className="mt-1 text-xs text-muted-foreground">Revoked. Call a tool again to see it refused.</p>
                      )}
                      <StepResult step={stepState.revoke} claimKeys={[]} />
                    </>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function ToolCallRow({ call }: { call: PlaygroundToolCall }) {
  const ok = call.http_status === 200 && !(call.response as { error?: unknown })?.error;
  const result = (call.response as { result?: { content?: { text?: string }[]; isError?: boolean } })?.result;
  const text = result?.content?.map((c) => c.text).join("\n");
  const resp = call.response as { error?: string | { message?: string }; error_description?: string } | undefined;
  const rpcError =
    resp?.error_description || (typeof resp?.error === "object" ? resp.error.message : resp?.error);
  return (
    <li className={cn("rounded-md border p-2 text-xs", ok && !result?.isError ? "border-emerald-600/30" : "border-destructive/30")}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono font-medium">{call.tool}</span>
        <Badge variant={ok && !result?.isError ? "default" : "destructive"}>HTTP {call.http_status}</Badge>
        {call.token_scope && <span className="font-mono text-muted-foreground">token: {call.token_scope}</span>}
      </div>
      {call.reason && <p className="mt-1 text-sm">{call.reason}</p>}
      {call.www_authenticate && <p className="mt-1 break-all font-mono text-muted-foreground">{call.www_authenticate}</p>}
      {(text || rpcError) && (
        <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-muted/50 p-1.5 font-mono">{text || rpcError}</pre>
      )}
    </li>
  );
}
