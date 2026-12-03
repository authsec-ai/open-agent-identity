/**
 * The result of "Run protection check", grouped so a first-time user sees what
 * to fix and where: their server, AuthSec setup, then what works once those
 * pass. Each failing row says why it matters, what went wrong in plain words,
 * and offers the one action that fixes it. The backend's own wording sits under
 * "Technical details".
 */

import { Link } from "react-router-dom";
import { AlertTriangle, ArrowRight, CheckCircle2, ExternalLink, Loader2, Lock, RefreshCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ResourceServerValidationCheck } from "@/app/api/resourceServersApi";

import { headline, presentChecks, type CheckAction, type PresentedCheck } from "../protectionChecks";

interface ProtectionCheckResultsProps {
  applicationId: string;
  checks: ResourceServerValidationCheck[];
  onRecheck: () => void;
  rechecking: boolean;
  /** Opens the Setup step a fix points at. Without it the link only scrolls there. */
  onGoToStep?: (anchorId: string) => void;
}

const GROUPS = [
  { key: "server", title: "Your server", hint: "Fix in your code or hosting" },
  { key: "setup", title: "AuthSec setup", hint: "Fix here in the console" },
] as const;

export function ProtectionCheckResults({ applicationId, checks, onRecheck, rechecking, onGoToStep }: ProtectionCheckResultsProps) {
  const presented = presentChecks(checks);
  const title = headline(presented);

  return (
    <section
      aria-labelledby="protection-check-heading"
      className="space-y-4 rounded-lg border border-slate-200 bg-white p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 id="protection-check-heading" className="text-[15px] font-semibold text-slate-950">
            {title}
          </h4>
          <p className="mt-0.5 text-sm text-slate-600">
            {presented.allPassing
              ? "Your server is protected and people can sign in from their apps."
              : "Fix these and the rest follows."}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={onRecheck} disabled={rechecking}>
          {rechecking ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : <RefreshCcw className="mr-1.5 size-3.5" />}
          {rechecking ? "Checking…" : "Check again"}
        </Button>
      </div>

      {GROUPS.map((group) => {
        const rows = presented[group.key];
        if (rows.length === 0) return null;
        return (
          <div key={group.key} className="space-y-2">
            <GroupHeading title={group.title} hint={group.hint} />
            {rows.map((check) => (
              <CheckRow key={check.key} check={check} applicationId={applicationId} onGoToStep={onGoToStep} />
            ))}
          </div>
        );
      })}

      {presented.outcome.length > 0 ? (
        <div className="space-y-2">
          <GroupHeading
            title={presented.allPassing ? "What works now" : "What works once that's done"}
            hint="Follows from the checks above"
          />
          {presented.outcome.map((check) => (
            <OutcomeRow key={check.key} check={check} />
          ))}
        </div>
      ) : null}
    </section>
  );
}

function GroupHeading({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 pt-1">
      <h5 className="text-[11px] font-bold uppercase tracking-[0.06em] text-slate-500">{title}</h5>
      <span className="text-xs text-slate-400">{hint}</span>
    </div>
  );
}

function CheckRow({
  check,
  applicationId,
  onGoToStep,
}: {
  check: PresentedCheck;
  applicationId: string;
  onGoToStep?: (anchorId: string) => void;
}) {
  if (check.passing) {
    return (
      <div data-check={check.key} className="flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2">
        <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden />
        <p className="min-w-0 flex-1 text-[13px] font-medium text-slate-900">{check.title}</p>
        <span className="sr-only">Passing</span>
        <code className="hidden font-mono text-[11px] text-slate-500 sm:inline">{check.caption}</code>
      </div>
    );
  }

  return (
    <div data-check={check.key} className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-3">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700">
          <AlertTriangle className="size-3.5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="text-[13px] font-semibold text-slate-900">
            {check.title}
            <span className="sr-only"> (needs attention)</span>
          </p>
          {check.why ? <p className="text-[13px] leading-5 text-slate-600">{check.why}</p> : null}
          {check.fix ? <p className="text-sm leading-6 font-medium text-slate-900">{check.fix}</p> : null}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-0.5">
            {check.action ? <FixAction action={check.action} applicationId={applicationId} onGoToStep={onGoToStep} /> : null}
            {check.docs ? (
              <a
                href={check.docs}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[13px] text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline"
              >
                Learn more
                <ExternalLink className="size-3" aria-hidden />
              </a>
            ) : null}
          </div>
          <TechnicalDetails check={check} />
        </div>
      </div>
    </div>
  );
}

function FixAction({
  action,
  applicationId,
  onGoToStep,
}: {
  action: CheckAction;
  applicationId: string;
  onGoToStep?: (anchorId: string) => void;
}) {
  const className =
    "inline-flex items-center gap-1 text-[13px] font-semibold text-blue-700 underline-offset-2 hover:text-blue-800 hover:underline";
  if (action.kind === "link") {
    return (
      <Link to={`/applications/${applicationId}/${action.tab}`} className={className}>
        {action.label}
        <ArrowRight className="size-3.5" aria-hidden />
      </Link>
    );
  }
  return (
    <button
      type="button"
      className={className}
      onClick={() =>
        onGoToStep
          ? onGoToStep(action.targetId)
          : document.getElementById(action.targetId)?.scrollIntoView({ behavior: "smooth", block: "start" })
      }
    >
      {action.label}
      <ArrowRight className="size-3.5" aria-hidden />
    </button>
  );
}

function TechnicalDetails({ check }: { check: PresentedCheck }) {
  return (
    <details className="group pt-0.5">
      <summary className="cursor-pointer list-none text-xs text-slate-500 select-none hover:text-slate-700 [&::-webkit-details-marker]:hidden">
        <span className="inline-block transition-transform group-open:rotate-90">▸</span> Technical details
      </summary>
      <div className="mt-2 space-y-1.5 rounded-md border border-slate-200 bg-white px-3 py-2">
        <p className="font-mono text-[11px] text-slate-500">{check.caption}</p>
        <p className="text-xs leading-5 break-words text-slate-700">{check.message}</p>
        {check.observed ? (
          <code className="block overflow-auto rounded bg-slate-950/95 px-2.5 py-2 font-mono text-[11px] leading-5 text-slate-100">
            {check.observed}
          </code>
        ) : null}
      </div>
    </details>
  );
}

function OutcomeRow({ check }: { check: PresentedCheck }) {
  return (
    <div
      data-check={check.key}
      className={cn(
        "flex items-start gap-3 rounded-lg border px-3 py-2",
        check.passing ? "border-emerald-200 bg-emerald-50/60" : "border-slate-200 bg-slate-50",
      )}
    >
      {check.passing ? (
        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />
      ) : (
        <Lock className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden />
      )}
      <div className="min-w-0 flex-1">
        <p className={cn("text-[13px] font-medium", check.passing ? "text-slate-900" : "text-slate-700")}>
          {check.title}
          {check.passing ? <span className="sr-only"> (working)</span> : null}
        </p>
        {check.passing ? null : (
          <p className="mt-0.5 text-xs leading-5 text-slate-500">
            {check.waitingOn ? `Waiting on: ${check.waitingOn.join(" · ")}` : check.fix}
          </p>
        )}
      </div>
    </div>
  );
}
