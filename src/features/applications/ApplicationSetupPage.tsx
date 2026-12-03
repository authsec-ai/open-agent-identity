/**
 * `ApplicationSetupPage`: connect an MCP server to AuthSec in four steps.
 *
 *   1. Add AuthSec to your code (a coding-agent prompt, or install by hand)
 *   2. Add your settings (the env values, in the format you pick)
 *   3. Deploy to <address> (the address from Create, shown not re-asked)
 *   4. Check it's protected (the live protection check)
 *
 * The steps are an accordion: the one to do now is open, the rest are one line
 * each. A status bar listens for the server checking in (the SDK sends its tool
 * list when it starts), so steps 1–2 tick themselves and a wrong secret shows
 * up right away. The SDK and the format stay in the URL (?lang=&os=) so a
 * shared link keeps them.
 */

import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { formatDistanceToNow } from "date-fns";
import { AlertTriangle, ArrowRight, CheckCircle2, Copy, Eye, EyeOff, KeyRound, Loader2, RefreshCcw, ShieldCheck, Sparkles, XCircle } from "lucide-react";
import { toast } from "react-hot-toast";

import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { CodeBlock as SdkCodeBlock } from "@/components/ui/code-block";
import {
  useRotateResourceServerSecretMutation,
  type ResourceServerValidationResult,
  useValidateResourceServerMutation,
} from "@/app/api/resourceServersApi";
import { useGetSDKManifestStatusQuery } from "@/app/api/setupWizardApi";
import { ShowMeHowButton } from "@/features/tutorial/show-me/ShowMeHow";

import { useApplicationContext } from "./useApplicationContext";
import { SetupStep } from "./components/SetupStep";
import { DeployServerStep } from "./components/DeployServerStep";
import { ProtectionCheckResults } from "./components/ProtectionCheckResults";
import { presentChecks } from "./protectionChecks";
import { serverSignal, type ServerSignal } from "./serverSignal";
import { setupDemoContext } from "./setupDemo";
import {
  activeStep,
  computeSetupSteps,
  doneCount,
  loadConfirmedSteps,
  saveConfirmedSteps,
  SETUP_STEP_HINTS,
  SETUP_STEP_IDS,
  SETUP_STEP_ORDER,
  SETUP_STEP_TITLES,
  stepAfter,
  stepForAnchor,
  type ConfirmedSteps,
  type SetupStepKey,
} from "./setupSteps";
import {
  buildEnvSnippet,
  buildIntegrationPrompt,
  buildSDKContent,
  computeResourceURI,
  DEFAULT_ENV_SHELL,
  DEFAULT_INTEGRATION_LANGUAGE,
  INTEGRATION_LANGUAGE_LABELS,
  type EnvShell,
  type IntegrationLanguage,
} from "../resource-servers/resource-server-utils";

const LANG_VALUES: readonly IntegrationLanguage[] = ["go", "python", "typescript"];
const SHELL_VALUES: readonly EnvShell[] = ["dotenv", "bash", "pwsh", "cmd"];

/** Short labels for the format tabs; kept local so ENV_SHELL_LABELS stays unchanged. */
const SHELL_TAB_LABELS: Record<EnvShell, string> = {
  dotenv: ".env file",
  bash: "macOS / Linux",
  pwsh: "PowerShell",
  cmd: "CMD",
};

/** How often to look for the server checking in while setup isn't finished. */
const LISTEN_EVERY_MS = 5000;

function isLang(value: string | null): value is IntegrationLanguage {
  return value !== null && (LANG_VALUES as readonly string[]).includes(value);
}

function isShell(value: string | null): value is EnvShell {
  return value !== null && (SHELL_VALUES as readonly string[]).includes(value);
}

/** "Weather MCP" → "weather-mcp", for the `claude mcp add` name. */
function cliName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "my-mcp-server";
}

function ago(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : formatDistanceToNow(date, { addSuffix: true });
}

export default function ApplicationSetupPage() {
  const { application } = useApplicationContext();
  const location = useLocation();
  const createSecret = (location.state as { introspectionSecret?: string } | null)?.introspectionSecret ?? null;

  const [searchParams, setSearchParams] = useSearchParams();
  const langParam = searchParams.get("lang");
  const osParam = searchParams.get("os");
  const language: IntegrationLanguage = isLang(langParam) ? langParam : DEFAULT_INTEGRATION_LANGUAGE;
  const shell: EnvShell = isShell(osParam) ? osParam : DEFAULT_ENV_SHELL;

  const setParam = (key: "lang" | "os", value: string) => {
    const params = new URLSearchParams(searchParams);
    params.set(key, value);
    setSearchParams(params, { replace: true });
  };

  // Pin defaults into the URL on first mount so the URL is always shareable.
  useEffect(() => {
    if (langParam && osParam) return;
    const params = new URLSearchParams(searchParams);
    if (!langParam) params.set("lang", language);
    if (!osParam) params.set("os", shell);
    setSearchParams(params, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [lastValidation, setLastValidation] = useState<ResourceServerValidationResult | null>(null);
  const effectiveValidationStatus = lastValidation?.status ?? application.last_validation_status;
  const protectionPassed = effectiveValidationStatus === "passed";

  const { data: manifest, isLoading: manifestLoading } = useGetSDKManifestStatusQuery(application.id, {
    pollingInterval: protectionPassed ? 0 : LISTEN_EVERY_MS,
    skipPollingIfUnfocused: true,
  });
  const [rotateSecret, { isLoading: rotating }] = useRotateResourceServerSecretMutation();
  const [validate, { isLoading: validating }] = useValidateResourceServerMutation();

  const [secretValue, setSecretValue] = useState<string | null>(createSecret);
  const [installMode, setInstallMode] = useState<"agent" | "manual">("agent");
  const [promptOpen, setPromptOpen] = useState(false);
  const [confirmed, setConfirmed] = useState<ConfirmedSteps>(() => loadConfirmedSteps(application.id));
  /** The step the person opened (null: all closed). Unset: follow the step to do now. */
  const [openChoice, setOpenChoice] = useState<SetupStepKey | null | undefined>(undefined);

  const signal = serverSignal(manifest);
  const steps = computeSetupSteps({ manifestReceived: signal.kind === "connected", protectionPassed, confirmed });
  const current = activeStep(steps);
  const openKey = openChoice !== undefined ? openChoice : (current ?? "verify");

  const prompt = useMemo(() => buildIntegrationPrompt(language, application), [language, application]);
  const sdkContent = useMemo(() => buildSDKContent(language, application), [language, application]);
  const envSnippet = useMemo(() => buildEnvSnippet(application, secretValue, shell), [application, secretValue, shell]);
  const demoContext = useMemo(() => setupDemoContext(application), [application]);

  const languageLabel = INTEGRATION_LANGUAGE_LABELS[language];
  const serverUri = application.resource_uri || computeResourceURI(application.public_base_url, application.protected_base_path || "/mcp");
  const validationChecks = lastValidation?.checks ?? [];

  const openStep = (key: SetupStepKey) => {
    setOpenChoice(key);
    window.requestAnimationFrame(() =>
      document.getElementById(SETUP_STEP_IDS[key])?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  };

  const toggleStep = (key: SetupStepKey) => setOpenChoice(openKey === key ? null : key);

  const finishStep = (key: Exclude<SetupStepKey, "verify">) => {
    const next = { ...confirmed, [key]: true };
    setConfirmed(next);
    saveConfirmedSteps(application.id, next);
    const after = stepAfter(key);
    if (after) openStep(after);
  };

  const goToAnchor = (anchorId: string) => {
    const key = stepForAnchor(anchorId);
    if (key) openStep(key);
  };

  const handleCopy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied.`);
    } catch {
      toast.error("Couldn't copy. Select the text and copy it instead.");
    }
  };

  const handleRotate = async () => {
    if (!window.confirm("Make a new secret? Any server still using the old one stops working until you update it.")) return;
    try {
      const response = await rotateSecret(application.id).unwrap();
      setSecretValue(response.introspection_secret);
      toast.success("New secret made. It's in the settings below. Copy them now: AuthSec won't show it again.");
    } catch (err) {
      const apiErr = err as { data?: { error?: string } };
      toast.error(apiErr?.data?.error ?? "Couldn't make a new secret.");
    }
  };

  const handleValidate = async () => {
    try {
      const result = await validate(application.id).unwrap();
      setLastValidation(result);
      setOpenChoice("verify");
      if (result.status === "passed") {
        toast.success("Your server is protected.");
      } else {
        const { toFix } = presentChecks(result.checks);
        toast.error(
          toFix > 0
            ? `${toFix} ${toFix === 1 ? "thing" : "things"} to fix. See “${SETUP_STEP_TITLES.verify}”.`
            : `The check found problems. See “${SETUP_STEP_TITLES.verify}”.`,
        );
      }
    } catch (err) {
      const apiErr = err as { data?: { error?: string } };
      toast.error(apiErr?.data?.error ?? "Couldn't run the check.");
    }
  };

  const connected = signal.kind === "connected";
  const summaries: Record<SetupStepKey, string> = {
    sdk: connected ? "Your server checked in with the AuthSec SDK." : `You added the ${languageLabel} SDK.`,
    env: connected ? "Your server has its settings." : "You added the settings.",
    deploy: protectionPassed ? "Your server answers at this address." : "You deployed it.",
    verify: "Protected. Only signed-in people get through.",
  };

  const stepProps = (key: SetupStepKey) => ({
    id: SETUP_STEP_IDS[key],
    number: SETUP_STEP_ORDER.indexOf(key) + 1,
    title: key === "deploy" && serverUri ? `Deploy to ${serverUri}` : SETUP_STEP_TITLES[key],
    state: steps[key],
    open: openKey === key,
    onToggle: () => toggleStep(key),
    hint: SETUP_STEP_HINTS[key],
    summary: summaries[key],
  });

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 max-w-2xl space-y-1">
          <h2 className="text-[22px] leading-7 font-semibold text-slate-950">Connect your server</h2>
          <p className="text-sm text-slate-600">Four steps to put AuthSec in front of your MCP server, so only signed-in people get through.</p>
        </div>
        <ShowMeHowButton context={demoContext} size="sm" />
      </header>

      <StatusBar
        done={doneCount(steps)}
        signal={signal}
        loading={manifestLoading}
        protectedNow={protectionPassed}
        onFixSecret={() => openStep("env")}
      />

      <div className="space-y-2.5">
        {/* ── 1. Add AuthSec to your code ─────────────────────────────── */}
        <SetupStep {...stepProps("sdk")} nextLabel="Done, next step" onNext={() => finishStep("sdk")}>
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <Tabs value={installMode} onValueChange={(v) => setInstallMode(v as "agent" | "manual")}>
              <TabsList aria-label="How to install">
                <TabsTrigger value="agent">
                  <Sparkles className="mr-1.5 size-3.5" />
                  Coding agent · fastest
                </TabsTrigger>
                <TabsTrigger value="manual">Manual install</TabsTrigger>
              </TabsList>
            </Tabs>
            <div className="flex items-center gap-2.5">
              <span id="setup-sdk-label" className="text-[11px] font-bold tracking-[0.04em] text-slate-400 uppercase">
                Supported SDKs
              </span>
              <Tabs value={language} onValueChange={(v) => setParam("lang", v)}>
                <TabsList aria-labelledby="setup-sdk-label">
                  {LANG_VALUES.map((l) => (
                    <TabsTrigger key={l} value={l}>
                      {INTEGRATION_LANGUAGE_LABELS[l]}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            </div>
          </div>

          {installMode === "agent" ? (
            <div className="space-y-3">
              <p className="text-sm text-slate-600">
                Open your server&apos;s project in Claude Code, Cursor or another coding agent and paste this prompt. It adds the {languageLabel} SDK
                using this app&apos;s real values.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button onClick={() => void handleCopy(prompt, "Prompt")}>
                  <Copy className="size-4" aria-hidden />
                  Copy prompt
                </Button>
                <Button variant="ghost" onClick={() => setPromptOpen((o) => !o)} aria-expanded={promptOpen}>
                  {promptOpen ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                  {promptOpen ? "Hide prompt" : "Preview prompt"}
                </Button>
              </div>
              {promptOpen ? (
                <SdkCodeBlock code={prompt} language="prompt" title={`Coding-agent prompt · ${languageLabel}`} maxHeight={288} />
              ) : null}
            </div>
          ) : (
            <ol className="space-y-4">
              {sdkContent.snippets.map((snippet, i) => {
                const command = snippet.title === "Install" || snippet.title === "Run";
                const label = snippet.title === "Install" ? "Install the SDK" : snippet.title === "Run" ? "Run it" : `Add it to ${snippet.title}`;
                return (
                  <li key={snippet.title} className="space-y-2">
                    <p className="text-[13px] font-semibold text-slate-900">
                      {i + 1}. {label}
                    </p>
                    <SdkCodeBlock code={snippet.code} language={command ? "bash" : language} title={command ? undefined : snippet.title} />
                  </li>
                );
              })}
            </ol>
          )}
        </SetupStep>

        {/* ── 2. Add your settings ────────────────────────────────────── */}
        <SetupStep {...stepProps("env")} nextLabel="Done, next step" onNext={() => finishStep("env")}>
          <p className="text-sm text-slate-600">
            Your server reads these when it starts. Put them in your host&apos;s secret settings, or paste them into the terminal where you run it.
          </p>
          <SecretNotice rejected={signal.kind === "rejected"} hasSecret={Boolean(secretValue)} onRotate={handleRotate} rotating={rotating} />
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span id="setup-format-label" className="text-[11px] font-bold tracking-[0.04em] text-slate-400 uppercase">
                  Format
                </span>
                <Tabs value={shell} onValueChange={(v) => setParam("os", v)}>
                  <TabsList aria-labelledby="setup-format-label">
                    {SHELL_VALUES.map((s) => (
                      <TabsTrigger key={s} value={s}>
                        {SHELL_TAB_LABELS[s]}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
              </div>
              <Button size="sm" onClick={() => void handleCopy(envSnippet, "Settings")}>
                <Copy className="size-3.5" aria-hidden />
                Copy settings
              </Button>
            </div>
            <SdkCodeBlock code={envSnippet} language={shell} title={shell === "dotenv" ? ".env" : undefined} />
          </div>
        </SetupStep>

        {/* ── 3. Deploy to <address> ─────────────────────────────────── */}
        <SetupStep {...stepProps("deploy")} nextLabel="Done, check it" onNext={() => finishStep("deploy")}>
          <DeployServerStep application={application} language={language} />
        </SetupStep>

        {/* ── 4. Check it's protected ─────────────────────────────────── */}
        <SetupStep {...stepProps("verify")}>
          <p className="text-sm text-slate-600">
            AuthSec calls your server the way Claude or Cursor would, and confirms that only signed-in people get through.
          </p>
          {validationChecks.length > 0 ? (
            <ProtectionCheckResults
              applicationId={application.id}
              checks={validationChecks}
              onRecheck={handleValidate}
              rechecking={validating}
              onGoToStep={goToAnchor}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={() => void handleValidate()} disabled={validating}>
                {validating ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
                {validating ? "Checking your server…" : "Run the check"}
              </Button>
              {application.last_validation_status ? (
                <span className="text-sm text-slate-500">
                  Last check {protectionPassed ? "passed" : "found problems"}
                  {application.last_validated_at ? ` ${ago(application.last_validated_at)}` : ""}. Run it again to see the details.
                </span>
              ) : null}
            </div>
          )}
          {protectionPassed ? <ProtectedNext applicationId={application.id} name={application.name} uri={serverUri} /> : null}
        </SetupStep>
      </div>
    </div>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────

/** Progress, and whether AuthSec has heard from the server yet. */
function StatusBar({
  done,
  signal,
  loading,
  protectedNow,
  onFixSecret,
}: {
  done: number;
  signal: ServerSignal;
  loading: boolean;
  /** The last check passed, so there's nothing to wait for even without a check-in. */
  protectedNow: boolean;
  onFixSecret: () => void;
}) {
  const total = SETUP_STEP_ORDER.length;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="text-[13px] font-semibold text-slate-900">
          {done} of {total} done
        </span>
        <span
          role="progressbar"
          aria-label="Setup progress"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          className="h-1.5 w-28 overflow-hidden rounded-full bg-slate-200"
        >
          <span className="block h-full rounded-full bg-emerald-500 transition-[width] duration-500" style={{ width: `${(done / total) * 100}%` }} />
        </span>
      </div>

      <div role="status" aria-live="polite" className="flex min-w-0 items-center gap-2 text-[13px]">
        {loading ? (
          <>
            <Loader2 className="size-3.5 animate-spin text-slate-400" aria-hidden />
            <span className="text-slate-600">Looking for your server…</span>
          </>
        ) : signal.kind === "connected" ? (
          <>
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden />
            <span className="text-slate-700">
              <span className="font-medium text-slate-900">Server connected</span>
              {signal.toolCount !== null ? ` · ${signal.toolCount} ${signal.toolCount === 1 ? "tool" : "tools"}` : ""} · {ago(signal.at)}
            </span>
          </>
        ) : signal.kind === "rejected" ? (
          <>
            <XCircle className="size-4 shrink-0 text-red-600" aria-hidden />
            <span className="font-medium text-red-700">Your server checked in with the wrong secret</span>
            <button type="button" onClick={onFixSecret} className="font-semibold text-blue-700 hover:underline">
              Fix it
            </button>
          </>
        ) : signal.kind === "waiting" && protectedNow ? (
          <>
            <ShieldCheck className="size-4 shrink-0 text-emerald-600" aria-hidden />
            <span className="font-medium text-slate-900">Protected</span>
          </>
        ) : signal.kind === "failed" ? (
          <>
            <AlertTriangle className="size-4 shrink-0 text-amber-600" aria-hidden />
            <span className="text-slate-700">{signal.reason}</span>
          </>
        ) : (
          <>
            <span className="relative flex size-2.5 shrink-0" aria-hidden>
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-blue-400 opacity-60 motion-reduce:animate-none" />
              <span className="relative inline-flex size-2.5 rounded-full bg-blue-500" />
            </span>
            <span className="text-slate-600">Waiting for your server to check in. It does when it starts with your settings.</span>
          </>
        )}
      </div>
    </div>
  );
}

/** Where the secret is, or how to get a new one. */
function SecretNotice({
  rejected,
  hasSecret,
  onRotate,
  rotating,
}: {
  rejected: boolean;
  hasSecret: boolean;
  onRotate: () => void;
  rotating: boolean;
}) {
  const tone = rejected ? "border-red-200 bg-red-50" : hasSecret ? "border-amber-200 bg-amber-50" : "border-slate-200 bg-slate-50";
  const text = rejected
    ? "Your server checked in with a secret AuthSec doesn't recognise. Make a new one, then update the settings where your server runs."
    : hasSecret
      ? "Your secret is in the settings below. AuthSec shows it only once, so copy them now."
      : "Your secret was shown once, when you created this app, so it's a placeholder below. Lost it? Make a new one.";
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3", tone)}>
      <p className="flex min-w-0 flex-1 basis-64 items-start gap-2 text-[13px] text-slate-700">
        <KeyRound className={cn("mt-0.5 size-4 shrink-0", rejected ? "text-red-600" : "text-amber-600")} aria-hidden />
        {text}
      </p>
      {hasSecret && !rejected ? null : (
        <Button size="sm" variant="outline" onClick={onRotate} disabled={rotating} className="bg-white">
          {rotating ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCcw className="size-3.5" />}
          Make a new secret
        </Button>
      )}
    </div>
  );
}

/** After a passing check: try it from a real app, then what to do next. */
function ProtectedNext({ applicationId, name, uri }: { applicationId: string; name: string; uri: string }) {
  return (
    <div className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/60 p-4">
      <p className="flex items-center gap-2 text-[14px] font-semibold text-emerald-900">
        <ShieldCheck className="size-4" aria-hidden />
        Your server is protected
      </p>
      <p className="text-sm text-slate-700">Try it from Claude Code. It asks you to sign in before it can use your tools:</p>
      <SdkCodeBlock code={`claude mcp add --transport http ${cliName(name)} ${uri}`} language="bash" />
      <Link
        to={`/applications/${applicationId}/tools`}
        className="inline-flex items-center gap-1 text-[13px] font-semibold text-blue-700 hover:text-blue-800 hover:underline"
      >
        Next: choose who can use each tool
        <ArrowRight className="size-3.5" aria-hidden />
      </Link>
    </div>
  );
}
