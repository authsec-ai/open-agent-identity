import { useEffect, useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, ChevronDown, ChevronRight, Circle, ExternalLink, Loader2, Play, PlayCircle, RotateCcw } from "lucide-react";
import { toast } from "react-hot-toast";
import { useGetPlaygroundQuery } from "@/app/api/playgroundApi";
import { useAppDispatch } from "@/app/hooks";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { demoVersion, getDemoDb, notifyDemoChange, subscribeDemo } from "../demo/state";
import { refreshDemoQueries } from "../refresh";
import { cancelLiveRun, liveContext, runLiveAll, runLiveStep, setLiveAvailable, useLiveRunStatus } from "./liveRun";
import { resetSampleRun } from "./provision";
import { SAMPLE_APP_ID, SAMPLE_STEPS, type SampleCall, type SampleRunState, type SampleStepId } from "./sampleData";
import { SAMPLE_STEP_LABELS, sampleRun } from "./sampleRun";

const LIVE_HELP: Record<SampleStepId, string> = {
  authenticate:
    "AuthSec's real sign-in page opens in a pop-up, with Sam's test sign-in offered. AuthSec returns an ID token that says who Sam is.",
  consent:
    "In the same pop-up, AuthSec's consent screen asks Sam what the agent may do and for how long. What Sam allows becomes the consent grant.",
  idJag: "The agent swaps Sam's ID token for an ID-JAG, signed by AuthSec: a short-lived assertion naming the Notes server as its audience.",
  toolCall:
    "The ID-JAG becomes an access token carrying only what Sam's Editor role allows. The agent calls create_note, then tries delete_note on the new note.",
  revoke: "The access token is revoked. The agent tries list_notes again with it and is refused straight away.",
};

const SIMULATED_HELP: Record<SampleStepId, string> = {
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
    case "consent": {
      const scopes = getDemoDb().consents.find((c) => c.id === state.consentId)?.granted_scopes ?? [];
      return (
        <p className="text-[13px]">
          Grant created for <span className="font-medium">{scopes.join(" ") || "(no scopes)"}</span>.{" "}
          <Link to={`/applications/${SAMPLE_APP_ID}/consent-grants`} className="font-medium text-(--color-primary) hover:underline">
            See it on Consent Grants →
          </Link>
        </p>
      );
    }
    case "idJag":
      return state.idJag ? (
        <div className="space-y-2">
          <p className="text-[12px] text-muted-foreground">
            Decoded ID-JAG (header, then claims).{" "}
            {state.mode === "live" ? "Signed by AuthSec; the token itself is shortened." : "Simulated tokens are not really signed."}
          </p>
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
 * The sample run on the test app: sign-in, consent, ID-JAG, tool call and
 * revoke. It runs live against the Playground backend when that is on (real
 * sign-in, real tokens, the hosted Notes MCP server) and is simulated in the
 * browser otherwise. Either way each step updates the test app's other tabs.
 */
export function SampleRunPanel() {
  useSyncExternalStore(subscribeDemo, demoVersion);
  const dispatch = useAppDispatch();
  const [open, setOpen] = useState<SampleStepId | null>(null);
  const live = useLiveRunStatus();
  const playground = useGetPlaygroundQuery();
  const state = getDemoDb().sampleRun;
  const completed = state?.completed ?? [];
  const next = SAMPLE_STEPS.find((s) => !completed.includes(s));

  // Live when the Playground backend is on with ID-JAG; simulated otherwise.
  const liveReady = playground.data ? playground.data.id_jag_ready : playground.isError ? false : null;
  useEffect(() => {
    if (liveReady !== null) setLiveAvailable(liveReady);
  }, [liveReady]);
  const mode = state?.mode ?? (liveReady === null ? null : liveReady ? "live" : "simulated");
  const isLive = mode === "live";
  const sam = playground.data?.people.find((p) => p.person === "sam");
  const working = live.busy !== null;

  const refresh = () => {
    notifyDemoChange();
    refreshDemoQueries(dispatch);
  };

  const act = (fn: () => void, then?: SampleStepId) => {
    try {
      fn();
      refresh();
      if (then) setOpen(then);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const runStep = (step: SampleStepId) => {
    if (!isLive) return act(() => sampleRun[step](getDemoDb()), step);
    // The pop-up must open from this click, or the browser blocks it.
    const popup = step === "authenticate" ? window.open("about:blank", "authsec-sample-signin", "width=520,height=720") : null;
    if (step === "authenticate" && !popup) toast("Your browser blocked the pop-up, so AuthSec signs Sam in itself.");
    void runLiveStep(liveContext(getDemoDb(), dispatch), step, popup).then((ok) => ok && setOpen(step === "authenticate" ? "consent" : step));
  };

  const runAll = () => {
    if (!isLive) return act(() => sampleRun.runAll(getDemoDb()), "revoke");
    void runLiveAll(liveContext(getDemoDb(), dispatch)).then((ok) => ok && setOpen("revoke"));
  };

  const reset = () => {
    cancelLiveRun();
    act(() => resetSampleRun(getDemoDb()));
    setOpen(null);
  };

  return (
    <section data-tour="sample-run" className="rounded-xl border border-(--color-primary-soft-strong) bg-(--color-primary-soft) p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
            Sample run
            {mode ? (
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[11px] font-medium",
                  isLive ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700",
                )}
              >
                {isLive ? "Live" : "Simulated"}
              </span>
            ) : null}
          </h3>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            {isLive
              ? "The full path from sign-in to revoke, for real: AuthSec's sign-in and consent pages, signed tokens and the Playground's hosted Notes MCP server. Results show up on this app's other tabs."
              : mode === "simulated"
                ? "The full path from sign-in to revoke, simulated in this sandbox. The live run needs the Playground (with ID-JAG) turned on for this AuthSec server."
                : "Checking whether the live run is available…"}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={reset} disabled={!completed.length && !live.error && !working}>
            <RotateCcw className="icon-sm" /> Reset run
          </Button>
          <Button size="sm" className="text-white" onClick={runAll} disabled={!next || !mode || working}>
            <PlayCircle className="icon-sm" /> Run all
          </Button>
        </div>
      </div>

      {isLive && live.signInUrl ? (
        <div className="mt-3 rounded-lg border border-(--color-border-subtle) bg-(color:--color-surface-raised) p-3 text-[13px]">
          <p className="font-medium">Waiting for Sam to sign in and allow the agent in the pop-up.</p>
          {sam ? (
            <p className="mt-1 text-muted-foreground">
              The login page offers Sam's test sign-in. If it doesn't, use <span className="font-mono">{sam.email}</span> /{" "}
              <span className="font-mono">{sam.password}</span>.
            </p>
          ) : null}
          <a href={live.signInUrl} target="authsec-sample-signin" className="mt-1 inline-flex items-center gap-1 font-medium text-(--color-primary) hover:underline">
            Open the sign-in page <ExternalLink className="size-3" />
          </a>
        </div>
      ) : null}

      {live.error ? (
        <p className="mt-3 rounded-lg border border-red-300 bg-red-50 p-3 text-[13px] text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          {live.error}
        </p>
      ) : null}

      <ol className="mt-4 space-y-2">
        {SAMPLE_STEPS.map((step, i) => {
          const done = completed.includes(step);
          const isNext = step === next;
          const busy = live.busy === step || (step === "consent" && live.busy === "authenticate");
          const expanded = open === step && done && state;
          return (
            <li key={step} className="rounded-lg border border-(--color-border-subtle) bg-(color:--color-surface-raised)">
              <div className="flex items-start gap-3 p-3">
                {busy ? (
                  <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-(--color-primary)" />
                ) : done ? (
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
                  <p className="mt-0.5 text-[12px] leading-[18px] text-muted-foreground">{(isLive ? LIVE_HELP : SIMULATED_HELP)[step]}</p>
                </div>
                {isNext && mode ? (
                  <Button size="sm" className="shrink-0 text-white" onClick={() => runStep(step)} disabled={working}>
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
