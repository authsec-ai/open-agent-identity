import { useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, ChevronDown, ChevronRight, Circle, Play, PlayCircle, RotateCcw } from "lucide-react";
import { toast } from "react-hot-toast";
import { useAppDispatch } from "@/app/hooks";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { demoVersion, getDemoDb, notifyDemoChange, subscribeDemo } from "../demo/state";
import { refreshDemoQueries } from "../refresh";
import { resetSampleRun } from "./provision";
import { SAMPLE_APP_ID, SAMPLE_STEPS, type SampleCall, type SampleRunState, type SampleStepId } from "./sampleData";
import { SAMPLE_STEP_LABELS, sampleRun } from "./sampleRun";

const STEP_HELP: Record<SampleStepId, string> = {
  authenticate: "Sample Notes Agent sends Sam to AuthSec to sign in (authorization code + PKCE). AuthSec returns an ID token that says who Sam is.",
  consent: "Sam approves the agent's request. AuthSec records a consent grant for notes:read and notes:write, the scopes Sam's Editor role allows.",
  idJag: "The agent swaps Sam's ID token for an ID-JAG: a short-lived assertion that names this server as its audience and carries the consented scopes.",
  toolCall: "The ID-JAG becomes an access token for the server. create_note succeeds; delete_note is refused because Editor has no notes:delete.",
  revoke: "The access token is revoked. The agent tries list_notes again and gets a 401 straight away.",
};

const json = (v: unknown) => JSON.stringify(v, null, 2);

function Code({ value }: { value: unknown }) {
  return (
    <pre className="max-h-72 overflow-auto rounded-md bg-slate-950 p-3 font-mono text-[12px] leading-5 text-slate-100">
      {typeof value === "string" ? value : json(value)}
    </pre>
  );
}

function CallView({ call }: { call: SampleCall }) {
  const ok = call.status < 400;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2 text-[12px]">
        <span className={cn("rounded px-1.5 py-0.5 font-mono font-semibold", ok ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800")}>{call.status}</span>
        <span className="font-medium text-foreground">{call.label}</span>
      </div>
      <div className="grid gap-2 lg:grid-cols-2">
        <Code value={call.request} />
        <Code value={call.response} />
      </div>
    </div>
  );
}

/** What each finished step produced: the evidence the operator should look at. */
function StepArtifact({ step, state }: { step: SampleStepId; state: SampleRunState }) {
  const calls = (match: RegExp) => state.calls.filter((c) => match.test(c.label));
  switch (step) {
    case "authenticate":
      return (
        <div className="space-y-2">
          <p className="text-[12px] text-muted-foreground">ID token claims</p>
          <Code value={state.idToken} />
        </div>
      );
    case "consent":
      return (
        <p className="text-[13px]">
          Grant created for <span className="font-medium">notes:read notes:write</span>.{" "}
          <Link to={`/applications/${SAMPLE_APP_ID}/consent-grants`} className="font-medium text-(--color-primary) hover:underline">
            See it on Consent Grants →
          </Link>
        </p>
      );
    case "idJag":
      return state.idJag ? (
        <div className="space-y-2">
          <p className="text-[12px] text-muted-foreground">Decoded ID-JAG (header, then claims). Demo tokens are not really signed.</p>
          <div className="grid gap-2 lg:grid-cols-2">
            <Code value={state.idJag.header} />
            <Code value={state.idJag.claims} />
          </div>
        </div>
      ) : null;
    case "toolCall":
      return (
        <div className="space-y-3">
          {calls(/jwt-bearer|tools\/call (create|delete)_note/).map((c) => (
            <CallView key={c.id} call={c} />
          ))}
        </div>
      );
    case "revoke":
      return (
        <div className="space-y-3">
          {calls(/revoke|after revoke/).map((c) => (
            <CallView key={c.id} call={c} />
          ))}
        </div>
      );
  }
}

/**
 * The live sample run on the test app: sign-in, consent, ID-JAG, tool call and
 * revoke, each step changing the sandbox data the other tabs show.
 */
export function SampleRunPanel() {
  useSyncExternalStore(subscribeDemo, demoVersion);
  const dispatch = useAppDispatch();
  const [open, setOpen] = useState<SampleStepId | null>(null);
  const state = getDemoDb().sampleRun;
  const completed = state?.completed ?? [];
  const next = SAMPLE_STEPS.find((s) => !completed.includes(s));

  const act = (fn: () => void, then?: SampleStepId) => {
    try {
      fn();
      notifyDemoChange();
      refreshDemoQueries(dispatch);
      if (then) setOpen(then);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <section data-tour="sample-run" className="rounded-xl border border-(--color-primary-soft-strong) bg-(--color-primary-soft) p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold text-foreground">Sample run</h3>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            The full path from sign-in to revoke, against the sample MCP server running in this sandbox.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => act(() => resetSampleRun(getDemoDb()))} disabled={!completed.length}>
            <RotateCcw className="icon-sm" /> Reset run
          </Button>
          <Button size="sm" className="text-white" onClick={() => act(() => sampleRun.runAll(getDemoDb()), "revoke")} disabled={!next}>
            <PlayCircle className="icon-sm" /> Run all
          </Button>
        </div>
      </div>

      <ol className="mt-4 space-y-2">
        {SAMPLE_STEPS.map((step, i) => {
          const done = completed.includes(step);
          const isNext = step === next;
          const expanded = open === step && done && state;
          return (
            <li key={step} className="rounded-lg border border-(--color-border-subtle) bg-(color:--color-surface-raised)">
              <div className="flex items-start gap-3 p-3">
                {done ? (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-(--color-success)" />
                ) : (
                  <Circle className={cn("mt-0.5 size-4 shrink-0", isNext ? "text-(--color-primary)" : "text-muted-foreground")} />
                )}
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    disabled={!done}
                    onClick={() => setOpen(open === step ? null : step)}
                    className="flex items-center gap-1 text-left text-[13px] font-semibold text-foreground disabled:cursor-default"
                  >
                    {i + 1}. {SAMPLE_STEP_LABELS[step]}
                    {done ? expanded ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" /> : null}
                  </button>
                  <p className="mt-0.5 text-[12px] leading-[18px] text-muted-foreground">{STEP_HELP[step]}</p>
                </div>
                {isNext ? (
                  <Button size="sm" className="shrink-0 text-white" onClick={() => act(() => sampleRun[step](getDemoDb()), step)}>
                    <Play className="icon-sm" /> Run
                  </Button>
                ) : null}
              </div>
              {expanded ? (
                <div className="border-t border-(--color-border-subtle) p-3">
                  <StepArtifact step={step} state={state} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
