import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Pause, Play, PlayCircle, Server, ShieldCheck, Workflow } from "lucide-react";

import { useAppDispatch } from "@/app/hooks";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useSetTutorialMode } from "@/hooks/useTutorialMode";
import { cn } from "@/lib/utils";

import { refreshDemoQueries } from "../refresh";
import {
  addSampleApplication,
  addSampleConsent,
  addSampleM2MLog,
  agentRunLines,
  appName,
  clientConnectLines,
  GRANT_DURATIONS,
  SAMPLE_PERSON,
  serverInstallLines,
  serverRunLines,
  serverTools,
  serverVerifyLines,
  serviceRunLines,
  workloadRunLines,
  type GrantDuration,
  type ShowMeContext,
} from "./demoRun";
import { useReducedMotion } from "./motion";
import {
  ChatScene,
  ConsentScene,
  DeployScene,
  EditorScene,
  FinishScene,
  FlowScene,
  GatesScene,
  RunScene,
  TokenScene,
  ToolsScene,
  type FlowHop,
  type FlowNode,
} from "./scenes";

/** How long autoplay lingers on a finished scene before moving on. */
const AUTOPLAY_PAUSE_MS = 1200;

/**
 * "Show me how it's done": plays a simulated run of what was just set up, from
 * the code to the record it leaves in AuthSec. It autoplays like a video, can be
 * paused and stepped through, and works from the keyboard.
 */
export function ShowMeHowButton({
  context,
  onLeave,
  variant = "outline",
  size,
}: {
  context: ShowMeContext;
  /** Called when the demo navigates away (so a wizard underneath can close). */
  onLeave?: () => void;
  variant?: "outline" | "ghost" | "secondary";
  size?: "sm" | "default";
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} size={size} onClick={() => setOpen(true)}>
        <PlayCircle className="size-4" />
        Show me how it&apos;s done
      </Button>
      {open ? <ShowMeHowDialog context={context} onClose={() => setOpen(false)} onLeave={onLeave} /> : null}
    </>
  );
}

interface Step {
  label: string;
  render: (h: { onDone: () => void; autoplay: boolean }) => ReactNode;
  /** The step can't be left until the person acts (the consent page). */
  gated?: boolean;
}

function ShowMeHowDialog({ context, onClose, onLeave }: { context: ShowMeContext; onClose: () => void; onLeave?: () => void }) {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const setTutorialMode = useSetTutorialMode();
  const reducedMotion = useReducedMotion();

  const [index, setIndex] = useState(0);
  const [run, setRun] = useState(0);
  const [playing, setPlaying] = useState(!reducedMotion);
  const [sceneDone, setSceneDone] = useState(false);
  const [duration, setDuration] = useState<GrantDuration>(GRANT_DURATIONS[1]);
  const [allowed, setAllowed] = useState(false);

  const usesConsent = context.kind === "agent" || context.kind === "client";

  const goTo = useCallback((i: number) => {
    setIndex(i);
    setSceneDone(false);
  }, []);

  const openInAuthSec = () => {
    setTutorialMode(true);
    const route =
      context.kind === "application"
        ? addSampleApplication(context)
        : usesConsent
          ? addSampleConsent(context, duration)
          : addSampleM2MLog(context);
    refreshDemoQueries(dispatch);
    onClose();
    onLeave?.();
    navigate(route);
  };

  const replay = () => {
    setAllowed(false);
    setRun((r) => r + 1);
    goTo(0);
    setPlaying(!reducedMotion);
  };

  const steps: Step[] = useMemo(() => {
    const editor: Step = { label: context.kind === "client" ? "Add the server" : "Paste the code", render: ({ onDone }) => <EditorScene ctx={context} onDone={onDone} /> };
    const consent: Step = {
      label: "The person consents",
      gated: true,
      render: ({ autoplay }) => (
        <ConsentScene
          ctx={context}
          duration={duration}
          onDuration={setDuration}
          allowed={allowed}
          autoplay={autoplay}
          onAllow={() => {
            setAllowed(true);
            setSceneDone(true);
            // Stepping by hand: move on once the click has registered. Autoplay does this itself.
            if (!playing) window.setTimeout(() => goTo(3), 900);
          }}
        />
      ),
    };
    const finish = (title: string, body: string, action: string): Step => ({
      label: "See it in AuthSec",
      render: () => <FinishScene title={title} body={body} action={action} onAction={openInAuthSec} onReplay={replay} />,
    });

    if (context.kind === "application") {
      // Docs › Protect your MCP server (Python SDK), in its own order.
      const tools = serverTools(context);
      return [
        { label: "Install", render: ({ onDone }) => <RunScene ctx={context} lines={serverInstallLines()} emptyProject onDone={onDone} /> },
        { label: "Write server.py", render: ({ onDone }) => <EditorScene ctx={context} typeFile="server.py" onDone={onDone} /> },
        { label: "Add the settings", render: ({ onDone }) => <EditorScene ctx={context} typeFile=".env" onDone={onDone} /> },
        { label: "Run it", render: ({ onDone }) => <RunScene ctx={context} lines={serverRunLines(context)} onDone={onDone} /> },
        { label: "Deploy it", render: ({ onDone }) => <DeployScene ctx={context} onDone={onDone} /> },
        { label: "Verify", render: ({ onDone }) => <RunScene ctx={context} lines={serverVerifyLines(context, context.issuer ?? "https://app.authsec.ai")} onDone={onDone} /> },
        { label: "Map the tools", render: ({ onDone }) => <ToolsScene ctx={context} tools={tools} onDone={onDone} /> },
        { label: "The three gates", render: ({ onDone }) => <GatesScene tools={tools} onDone={onDone} /> },
        finish(
          `That's how ${appName(context)} gets protected`,
          `The SDK published the server's metadata and tools at startup, the server went online at its Resource URI, the tools got their scopes on the Tools tab, and from then on every call passes the three gates before your code runs. ${appName(context)} and its tools are now in the sample workspace.`,
          "See it on the Tools tab",
        ),
      ];
    }

    if (context.kind === "agent") {
      return [
        editor,
        { label: "Run it", render: ({ onDone }) => <RunScene ctx={context} lines={agentRunLines(context)} onDone={onDone} /> },
        consent,
        { label: "What the agent gets", render: ({ onDone }) => <TokenScene ctx={context} duration={duration} onDone={onDone} /> },
        finish(
          `That's the whole flow for ${context.name}`,
          `${context.name} ran its code, waited for an admin's approval, and acted for ${SAMPLE_PERSON.name} only after they consented for ${duration.label}. That consent, and when it ends, is now on the application's Consent grants page.`,
          "See it in Consent grants",
        ),
      ];
    }

    if (context.kind === "client") {
      return [
        editor,
        { label: "Connect", render: ({ onDone }) => <RunScene ctx={context} lines={clientConnectLines(context)} panelTitle="Output · MCP" onDone={onDone} /> },
        consent,
        { label: "Ask the assistant", render: ({ onDone }) => <ChatScene ctx={context} onDone={onDone} /> },
        { label: "What the app gets", render: ({ onDone }) => <TokenScene ctx={context} duration={duration} onDone={onDone} /> },
        finish(
          `That's how ${context.name} connects`,
          `${context.name} found AuthSec from the server's 401, ${SAMPLE_PERSON.name} signed in and allowed it for ${duration.label}, and every tool call carried their token. The consent is now on the application's Consent grants page.`,
          "See it in Consent grants",
        ),
      ];
    }

    const service: FlowNode = { icon: Server, title: context.name, sub: context.kind === "workload" ? "pod in your cluster" : "your service" };
    const authsec: FlowNode = { icon: ShieldCheck, title: "AuthSec", sub: "authorization server" };
    const app: FlowNode = { icon: Server, title: appName(context), sub: "the application" };

    if (context.kind === "workload") {
      const nodes: FlowNode[] = [service, { icon: Workflow, title: "SPIRE", sub: "workload attestation" }, authsec, app];
      const hops: FlowHop[] = [
        { from: 1, to: 0, title: "Attests the pod, issues a JWT-SVID", detail: context.spiffeId ?? "spiffe://…/ns/default/sa/…" },
        { from: 0, to: 2, title: "Trades the SVID for a token", detail: "grant_type=jwt-bearer · no client secret" },
        { from: 2, to: 0, title: "Returns a short-lived token", detail: "scopes from the workload's role" },
        { from: 0, to: 3, title: "Calls the application", detail: "MCP request with Authorization: Bearer <token>" },
        { from: 3, to: 2, title: "SDK checks the token and the tool's scope", detail: "allowed or denied, and logged to M2M logs" },
      ];
      return [
        editor,
        { label: "Deploy it", render: ({ onDone }) => <RunScene ctx={context} lines={workloadRunLines(context)} onDone={onDone} /> },
        { label: "How the call travels", render: ({ onDone }) => <FlowScene nodes={nodes} hops={hops} onDone={onDone} /> },
        finish(
          `That's the whole flow for ${context.name}`,
          `The pod proved who it is through SPIRE, traded that proof for a short-lived token, and called the application. No secret was stored anywhere. The sample request is now in M2M logs.`,
          "See it in M2M logs",
        ),
      ];
    }

    const nodes: FlowNode[] = [service, authsec, app];
    const hops: FlowHop[] = [
      { from: 0, to: 1, title: "Asks for a token", detail: "client ID + secret (or a signed JWT), grant_type=client_credentials" },
      { from: 1, to: 0, title: "Gets a short-lived token", detail: "scopes from its role · expires in 15 min" },
      { from: 0, to: 2, title: "Calls the application", detail: "MCP request with Authorization: Bearer <token>" },
      { from: 2, to: 1, title: "SDK checks the token and the tool's scope", detail: "allowed or denied, and logged to M2M logs" },
    ];
    return [
      editor,
      { label: "Run it", render: ({ onDone }) => <RunScene ctx={context} lines={serviceRunLines(context)} onDone={onDone} /> },
      { label: "How the call travels", render: ({ onDone }) => <FlowScene nodes={nodes} hops={hops} onDone={onDone} /> },
      finish(
        `That's the whole flow for ${context.name}`,
        `${context.name} got a short-lived token with its credentials and called the application with it. AuthSec checked and recorded every call; the sample request is now in M2M logs.`,
        "See it in M2M logs",
      ),
    ];
    // openInAuthSec and replay only read state that is part of the deps below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context, duration, allowed, playing, goTo]);

  const step = steps[index];
  const last = index === steps.length - 1;
  const blocked = Boolean(step.gated) && !allowed;

  // Autoplay: once a scene has played, linger a moment, then move on.
  useEffect(() => {
    if (!playing || !sceneDone || last) return;
    const id = window.setTimeout(() => goTo(index + 1), AUTOPLAY_PAUSE_MS);
    return () => window.clearTimeout(id);
  }, [playing, sceneDone, last, index, goTo]);

  // Autoplay stops at the end.
  useEffect(() => {
    if (last) setPlaying(false);
  }, [last]);

  // Keyboard: ← and → step, Space plays or pauses (not while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.key === "ArrowRight" && !last && !blocked) {
        e.preventDefault();
        goTo(index + 1);
      } else if (e.key === "ArrowLeft" && index > 0) {
        e.preventDefault();
        goTo(index - 1);
      } else if (e.key === " " && !last && t?.tagName !== "BUTTON") {
        e.preventDefault();
        setPlaying((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, last, blocked, goTo]);

  const markDone = useCallback(() => setSceneDone(true), []);

  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent className="flex h-[100dvh] max-w-full flex-col gap-0 rounded-none p-0 sm:h-[min(90vh,800px)] sm:max-w-5xl sm:rounded-xl">
        <DialogHeader className="space-y-1 border-b border-(--color-border-subtle) px-4 pt-5 pb-3 text-left sm:px-6">
          <DialogTitle className="pr-8 text-[15px]">Show me how it&apos;s done · {context.name}</DialogTitle>
          <DialogDescription className="text-[12px]">
            A simulated run with sample data, using what you just set up. Nothing here touches your real workspace.
          </DialogDescription>
          <ol className="flex flex-wrap items-center gap-x-2 gap-y-2 pt-3" aria-label="Progress">
            {steps.map((s, i) => {
              const reachable = i <= index || (!blocked && i === index + 1);
              return (
                <li key={s.label} className="flex items-center gap-2" aria-current={i === index ? "step" : undefined}>
                  <button type="button" disabled={!reachable} onClick={() => goTo(i)} className="flex items-center gap-2 disabled:cursor-default">
                    <span
                      className={cn(
                        "grid size-6 shrink-0 place-items-center rounded-full border text-[11px] font-semibold transition-colors",
                        i < index && "border-(--color-primary) bg-(--color-primary) text-white",
                        i === index && "border-(--color-primary) text-(--color-primary)",
                        i > index && "border-(--color-border-subtle) text-(--color-text-subtle)",
                      )}
                    >
                      {i < index ? <Check className="size-3.5" /> : i + 1}
                    </span>
                    <span className={cn("text-[13px]", i === index ? "font-medium text-(--color-text)" : "hidden text-(--color-text-muted) md:inline")}>{s.label}</span>
                  </button>
                  {i < steps.length - 1 ? <span aria-hidden className="mx-1 h-px w-4 bg-(--color-border-subtle) md:w-5" /> : null}
                </li>
              );
            })}
          </ol>
          <div className="flex gap-1 pt-2" aria-hidden>
            {steps.map((s, i) => (
              <span key={s.label} className="h-1 flex-1 overflow-hidden rounded-full bg-(--color-surface-subtle)">
                <span
                  className={cn(
                    "block h-full rounded-full bg-(--color-primary) transition-all duration-500",
                    i < index || (i === index && sceneDone) ? "w-full" : i === index ? "w-1/2 animate-pulse" : "w-0",
                  )}
                />
              </span>
            ))}
          </div>
        </DialogHeader>

        <div key={`${run}-${index}`} className="min-h-0 flex-1 p-3 sm:p-5">
          {step.render({ onDone: markDone, autoplay: playing })}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-(--color-border-subtle) px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {!last ? (
              <Button variant="outline" size="sm" onClick={() => setPlaying((p) => !p)} aria-label={playing ? "Pause" : "Play"}>
                {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
                <span className="hidden sm:inline">{playing ? "Pause" : "Play"}</span>
              </Button>
            ) : null}
            <p className="hidden truncate text-[12px] text-(--color-text-muted) sm:block">
              {blocked && !playing
                ? `Pick how long, then click Allow as ${SAMPLE_PERSON.name}.`
                : "Sample data · ← → to step, Space to play or pause"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {index > 0 ? (
              <Button variant="ghost" onClick={() => goTo(index - 1)}>
                Back
              </Button>
            ) : null}
            {last ? (
              <Button variant="outline" onClick={onClose}>
                Close
              </Button>
            ) : (
              <Button className="text-white" onClick={() => goTo(index + 1)} disabled={blocked}>
                Next
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
