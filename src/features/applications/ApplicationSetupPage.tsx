/**
 * `ApplicationSetupPage` — Protect endpoint, a four-step wizard.
 *
 * Steps:
 *   1. Pick your stack (language + shell — drives every snippet below)
 *   2. Wire the AuthSec SDK (coding-agent prompt OR manual snippet)
 *   3. Configure environment (.env or OS-aware shell exports, with secret)
 *   4. Verify protection (bearer challenge + manifest)
 *
 * The lang + shell selections persist in the URL (?lang=&os=) so the page is
 * shareable and survives reload. All snippet generation goes through
 * `resource-server-utils` so the SDK guide page and the docs share a single
 * source of truth.
 */

import { useEffect, useMemo, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import {
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  RefreshCcw,
  Sparkles,
  Settings2,
} from "lucide-react";
import { toast } from "react-hot-toast";

import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { CodeBlock as SdkCodeBlock } from "@/components/ui/code-block";
import {
  useRotateResourceServerSecretMutation,
  useUpdateResourceServerMutation,
  type ResourceServerValidationResult,
  useValidateResourceServerMutation,
} from "@/app/api/resourceServersApi";
import { useGetSDKManifestStatusQuery } from "@/app/api/setupWizardApi";

import { useApplicationContext } from "./useApplicationContext";
import { SetupStep, type SetupStepState } from "./components/SetupStep";
import { DeployServerStep } from "./components/DeployServerStep";
import { ProtectionCheckResults } from "./components/ProtectionCheckResults";
import { presentChecks, SETUP_ANCHORS } from "./protectionChecks";
import {
  buildEnvSnippet,
  buildIntegrationPrompt,
  buildSDKContent,
  getOSDefaultShell,
  INTEGRATION_LANGUAGE_LABELS,
  type EnvShell,
  type IntegrationLanguage,
} from "../resource-servers/resource-server-utils";

const LANG_VALUES: readonly IntegrationLanguage[] = ["go", "python", "typescript"];
const SHELL_VALUES: readonly EnvShell[] = ["dotenv", "bash", "pwsh", "cmd"];

/** Short labels for the shell tab triggers — kept local so ENV_SHELL_LABELS stays unchanged. */
const SHELL_TAB_LABELS: Record<EnvShell, string> = {
  dotenv: ".env file",
  bash: "macOS / Linux",
  pwsh: "PowerShell",
  cmd: "CMD",
};

function isLang(value: string | null): value is IntegrationLanguage {
  return value !== null && (LANG_VALUES as readonly string[]).includes(value);
}

function isShell(value: string | null): value is EnvShell {
  return value !== null && (SHELL_VALUES as readonly string[]).includes(value);
}

export default function ApplicationSetupPage() {
  const { application } = useApplicationContext();
  const location = useLocation();
  const createSecret =
    (location.state as { introspectionSecret?: string } | null)?.introspectionSecret ??
    null;

  const [searchParams, setSearchParams] = useSearchParams();
  const langParam = searchParams.get("lang");
  const osParam = searchParams.get("os");
  const language: IntegrationLanguage = isLang(langParam) ? langParam : "go";
  const shell: EnvShell = isShell(osParam) ? osParam : getOSDefaultShell();

  const setLanguage = (next: IntegrationLanguage) => {
    const params = new URLSearchParams(searchParams);
    params.set("lang", next);
    setSearchParams(params, { replace: true });
  };
  const setShell = (next: EnvShell) => {
    const params = new URLSearchParams(searchParams);
    params.set("os", next);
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

  const { data: manifest, isLoading: manifestLoading } =
    useGetSDKManifestStatusQuery(application.id);
  const [rotateSecret, { isLoading: rotating }] =
    useRotateResourceServerSecretMutation();
  const [validate, { isLoading: validating }] =
    useValidateResourceServerMutation();
  const [updateRS, { isLoading: savingModes }] =
    useUpdateResourceServerMutation();

  const [regModes, setRegModes] = useState<string[]>(
    application.registration_modes ?? ["dcr", "cimd"],
  );

  const toggleMode = async (mode: string) => {
    const next = regModes.includes(mode)
      ? regModes.filter((m) => m !== mode)
      : [...regModes, mode];
    setRegModes(next);
    try {
      await updateRS({ id: application.id, body: { registration_modes: next } }).unwrap();
      toast.success("Registration modes updated.");
    } catch {
      setRegModes(regModes);
      toast.error("Failed to save registration modes.");
    }
  };

  const [secretValue, setSecretValue] = useState<string | null>(createSecret);
  const [secretVisible, setSecretVisible] = useState(Boolean(createSecret));
  const [installMode, setInstallMode] = useState<"agent" | "manual">("agent");
  const [lastValidation, setLastValidation] =
    useState<ResourceServerValidationResult | null>(null);

  const prompt = useMemo(
    () => buildIntegrationPrompt(language, application),
    [language, application],
  );
  const sdkContent = useMemo(
    () => buildSDKContent(language, application),
    [language, application],
  );
  const envSnippet = useMemo(
    () => buildEnvSnippet(application, secretValue, shell),
    [application, secretValue, shell],
  );

  const handleCopy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied.`);
    } catch {
      toast.error("Couldn't copy. Use the visible text instead.");
    }
  };

  const handleRotate = async () => {
    if (
      !window.confirm(
        "Rotate the introspection secret? Existing deployments will need to be updated with the new value.",
      )
    )
      return;
    try {
      const response = await rotateSecret(application.id).unwrap();
      setSecretValue(response.introspection_secret);
      setSecretVisible(true);
      toast.success(
        "Secret rotated. Copy the new value now — AuthSec won't show it again.",
      );
    } catch (err) {
      const apiErr = err as { data?: { error?: string } };
      toast.error(apiErr?.data?.error ?? "Couldn't rotate secret.");
    }
  };

  const handleValidate = async () => {
    try {
      const result = await validate(application.id).unwrap();
      setLastValidation(result);
      if (result.status === "passed") {
        toast.success("Protection check passed.");
      } else {
        const { toFix } = presentChecks(result.checks);
        toast.error(
          toFix > 0
            ? `${toFix} ${toFix === 1 ? "thing" : "things"} to fix. See the steps under Verify protection.`
            : "Protection check found issues. See the details under Verify protection.",
        );
      }
    } catch (err) {
      const apiErr = err as { data?: { error?: string } };
      toast.error(apiErr?.data?.error ?? "Validation failed.");
    }
  };

  const manifestPassed = Boolean(manifest?.last_success);
  const effectiveValidationStatus =
    lastValidation?.status ?? application.last_validation_status;
  const protectionPassed = effectiveValidationStatus === "passed";
  const validationChecks = lastValidation?.checks ?? [];
  const step4State: SetupStepState =
    manifestPassed && protectionPassed ? "done" : "active";

  return (
    <div className="space-y-0">
      <header className="mb-5 space-y-1">
        <h2 className="text-[22px] font-semibold leading-7 text-slate-950">
          Set up protection
        </h2>
        <p className="text-sm text-slate-600">
          Wire the AuthSec SDK, configure the environment for your shell, deploy
          the server, and verify that unauthenticated calls fail closed.
        </p>
      </header>

      {/* ── Step 1: Pick your stack ─────────────────────────────────── */}
      <SetupStep number={1} title="Pick your stack" state="active">
        <p className="text-sm text-slate-600">
          Choose the language and OS shell. Every snippet below adapts
          automatically — and the URL keeps your selection, so this page is
          shareable.
        </p>

        <div className="grid gap-4 sm:grid-cols-[auto_1fr] sm:items-center">
          <span className="w-[4.5rem] shrink-0 text-[11px] font-bold uppercase tracking-[0.04em] text-slate-400">
            Language
          </span>
          <Tabs
            value={language}
            onValueChange={(v) => setLanguage(v as IntegrationLanguage)}
          >
            <TabsList>
              {LANG_VALUES.map((l) => (
                <TabsTrigger key={l} value={l}>
                  {INTEGRATION_LANGUAGE_LABELS[l]}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>

          <span className="w-[4.5rem] shrink-0 text-[11px] font-bold uppercase tracking-[0.04em] text-slate-400">
            Shell
          </span>
          <Tabs value={shell} onValueChange={(v) => setShell(v as EnvShell)}>
            <TabsList>
              {SHELL_VALUES.map((s) => (
                <TabsTrigger key={s} value={s}>
                  {SHELL_TAB_LABELS[s]}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
      </SetupStep>

      {/* Connector */}
      <div className="ml-[33px] h-3 w-px bg-slate-200" />

      {/* ── Step 2: Wire the SDK ────────────────────────────────────── */}
      <SetupStep number={2} title="Wire the AuthSec SDK" state="active">
        <Tabs
          value={installMode}
          onValueChange={(v) => setInstallMode(v as "agent" | "manual")}
        >
          <TabsList>
            <TabsTrigger value="agent">
              <Sparkles className="mr-1.5 size-3.5" />
              Coding agent · fastest
            </TabsTrigger>
            <TabsTrigger value="manual">Manual install</TabsTrigger>
          </TabsList>
        </Tabs>

        {installMode === "agent" ? (
          <>
            <p className="text-sm text-slate-600">
              Paste this prompt into Claude Code or Cursor. The agent reads
              your repo and wires the {INTEGRATION_LANGUAGE_LABELS[language]}{" "}
              SDK with real values from this resource server, including the
              instruction to remove legacy predefined scopes and use only
              AuthSec canonical scopes.
            </p>
            <SdkCodeBlock
              code={prompt}
              language="prompt"
              title={`Coding-agent prompt · ${INTEGRATION_LANGUAGE_LABELS[language]}`}
              maxHeight={288}
            />
          </>
        ) : (
          <>
            <p className="text-sm text-slate-600">
              Install the SDK and wrap your existing MCP handler. Same env
              vars as Step 3 below.
            </p>
            {sdkContent.snippets.map((snippet) => {
              const command = snippet.title === "Install" || snippet.title === "Run";
              return (
                <SdkCodeBlock
                  key={snippet.title}
                  code={snippet.code}
                  language={command ? "bash" : language}
                  title={command ? undefined : snippet.title}
                />
              );
            })}
          </>
        )}
      </SetupStep>

      {/* Connector */}
      <div className="ml-[33px] h-3 w-px bg-slate-200" />

      {/* ── Step 3: Configure environment ───────────────────────────── */}
      <SetupStep number={3} title="Configure environment" state="active">
        <SecretStrip
          secret={secretValue}
          visible={secretVisible}
          onToggleVisible={() => setSecretVisible((v) => !v)}
          onCopy={() =>
            handleCopy(
              secretValue ?? "",
              "Introspection secret",
            )
          }
          onRotate={handleRotate}
          rotating={rotating}
        />
        <p className="text-sm text-slate-600">
          Map these into your deployment&apos;s secret manager, or paste them straight into your shell.
        </p>
        <SdkCodeBlock
          code={envSnippet}
          language={shell}
          title={shell === "dotenv" ? ".env" : undefined}
        />
      </SetupStep>

      {/* Connector */}
      <div className="ml-[33px] h-3 w-px bg-slate-200" />

      {/* ── Step 4: Deploy your server ──────────────────────────────── */}
      <div id={SETUP_ANCHORS.deploy} className="scroll-mt-20">
        <DeployServerStep number={4} application={application} language={language} />
      </div>

      {/* Connector */}
      <div className="ml-[33px] h-3 w-px bg-slate-200" />

      {/* ── Step 5: Verify protection ───────────────────────────────── */}
      <SetupStep
        number={5}
        title="Verify protection"
        state={step4State}
        summary={
          step4State === "done"
            ? `Protection check passed and AuthSec has the SDK manifest. Launch is unlocked.`
            : undefined
        }
      >
        <p className="text-sm text-slate-600">
          AuthSec calls your deployed server the way Claude or VS Code would, and
          checks that it&apos;s locked, points apps to AuthSec, and that this
          console is set up for the people who&apos;ll sign in.
        </p>
        {validationChecks.length > 0 ? (
          <ProtectionCheckResults
            applicationId={application.id}
            checks={validationChecks}
            onRecheck={handleValidate}
            rechecking={validating}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={handleValidate} disabled={validating}>
              {validating ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : (
                <CheckCircle2 className="mr-2 size-4" />
              )}
              {validating ? "Checking your server…" : "Run protection check"}
            </Button>
            {application.last_validation_status ? (
              <span className="text-sm text-slate-500">
                Last check{" "}
                {protectionPassed ? "passed" : "needed attention"}. Run it again to
                see the details.
              </span>
            ) : null}
          </div>
        )}
        <p className="flex items-center gap-2 text-[13px] text-slate-600">
          {manifestLoading ? (
            <Loader2 className="size-3.5 animate-spin text-slate-400" aria-hidden />
          ) : manifestPassed ? (
            <CheckCircle2 className="size-3.5 text-emerald-600" aria-hidden />
          ) : (
            <span className="size-2 rounded-full bg-slate-300" aria-hidden />
          )}
          {manifest?.last_success
            ? `Your SDK sent its tool list: ${manifest.last_success.tool_count ?? "?"} tools${
                manifest.last_success.manifest_version
                  ? ` (v${manifest.last_success.manifest_version})`
                  : ""
              }.`
            : "Your SDK hasn't sent its tool list yet. It does this the first time an app lists your tools."}
        </p>
      </SetupStep>
      {/* ── Connector */}
      <div className="ml-[33px] h-3 w-px bg-slate-200" />

      {/* ── Client registration settings ────────────────────────────── */}
      <div id={SETUP_ANCHORS.registration} className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600">
            <Settings2 className="size-4" />
          </span>
          <div>
            <h3 className="text-[15px] font-semibold text-slate-950">Client registration</h3>
            <p className="text-sm text-slate-500">
              Control how AI agents and apps can register to access this MCP server.
            </p>
          </div>
        </div>
        <div className="space-y-3">
          <RegistrationModeRow
            mode="prereg"
            label="Pre-registration"
            description="Admin creates a client in the UI and copies the client_id to the agent's .env. Best for controlled, named deployments."
            enabled={regModes.includes("prereg")}
            saving={savingModes}
            onToggle={() => toggleMode("prereg")}
          />
          <RegistrationModeRow
            mode="dcr"
            label="Dynamic Client Registration (DCR)"
            description="Agent calls POST /oauth/register at startup and gets its own client_id per install. Used by Claude Code, Cursor, and most MCP clients."
            enabled={regModes.includes("dcr")}
            saving={savingModes}
            onToggle={() => toggleMode("dcr")}
          />
          <RegistrationModeRow
            mode="cimd"
            label="Client-Initiated Metadata Discovery (CIMD)"
            description="Agent hosts a JSON file at a public URL; that URL becomes the client_id. One identity across all installs."
            enabled={regModes.includes("cimd")}
            saving={savingModes}
            onToggle={() => toggleMode("cimd")}
          />
        </div>
        {regModes.length === 0 && (
          <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
            No registration mode is enabled — no clients can connect to this application.
          </p>
        )}
      </div>
    </div>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────

function SecretStrip({
  secret,
  visible,
  onToggleVisible,
  onCopy,
  onRotate,
  rotating,
}: {
  secret: string | null;
  visible: boolean;
  onToggleVisible: () => void;
  onCopy: () => void;
  onRotate: () => void;
  rotating: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-lg border px-4 py-3",
        secret ? "border-amber-200 bg-amber-50/60" : "border-slate-200 bg-slate-50",
      )}
    >
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-bold uppercase tracking-[0.06em] text-amber-700">
          One-time introspection secret
        </p>
        <code className="mt-0.5 block truncate font-mono text-[12px] leading-relaxed text-slate-800">
          {secret
            ? visible
              ? secret
              : "•".repeat(48)
            : "Rotate to generate a new value."}
        </code>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <Button size="sm" variant="outline" onClick={onCopy} disabled={!secret} className="h-7">
          <Copy className="mr-1 size-3" /> Copy
        </Button>
        <Button size="sm" variant="outline" onClick={onToggleVisible} disabled={!secret} className="h-7">
          {visible ? <EyeOff className="mr-1 size-3" /> : <Eye className="mr-1 size-3" />}
          {visible ? "Hide" : "Show"}
        </Button>
        <Button size="sm" variant="outline" onClick={onRotate} disabled={rotating} className="h-7">
          {rotating ? <Loader2 className="mr-1 size-3 animate-spin" /> : <RefreshCcw className="mr-1 size-3" />}
          Rotate
        </Button>
      </div>
    </div>
  );
}

function RegistrationModeRow({
  label,
  description,
  enabled,
  saving,
  onToggle,
}: {
  mode: string;
  label: string;
  description: string;
  enabled: boolean;
  saving: boolean;
  onToggle: () => void;
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-4 rounded-lg border px-4 py-3 transition-colors",
        enabled ? "border-blue-200 bg-blue-50/60" : "border-slate-200 bg-white",
      )}
    >
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold text-slate-900">{label}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        disabled={saving}
        onClick={onToggle}
        className={cn(
          "relative mt-0.5 inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50",
          enabled ? "bg-blue-600" : "bg-slate-200",
        )}
      >
        <span
          className={cn(
            "pointer-events-none inline-block size-4 rounded-full bg-white shadow-sm transition-transform",
            enabled ? "translate-x-4" : "translate-x-0",
          )}
        />
      </button>
    </div>
  );
}
