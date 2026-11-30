import { useEffect, useState } from "react";
import { AlertTriangle, ExternalLink, Globe, Loader2, Save } from "lucide-react";
import { toast } from "react-hot-toast";

import { useUpdateResourceServerMutation, type ResourceServer } from "@/app/api/resourceServersApi";
import { Button } from "@/components/ui/button";
import { CodeBlock } from "@/components/ui/code-block";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DOCS_BASE } from "@/lib/docs";

import { computeResourceURI, type IntegrationLanguage } from "../../resource-servers/resource-server-utils";
import { SetupStep } from "./SetupStep";

/**
 * How each SDK sample starts, and the port it listens on. Python and Go are the
 * docs' own commands (docs.authsec.dev/sdk/<lang>/protect-mcp-server); the
 * TypeScript docs show the server listening on 8080 but no run command.
 */
const RUN: Record<IntegrationLanguage, { command: string; port: number }> = {
  python: { command: "uvicorn server:app --host 0.0.0.0 --port 8000", port: 8000 },
  go: { command: "go run .", port: 8000 },
  typescript: { command: "npx tsx server.ts", port: 8080 },
};

const DEPLOY_DOCS: Record<IntegrationLanguage, string> = {
  python: `${DOCS_BASE}/sdk/python/protect-mcp-server`,
  go: `${DOCS_BASE}/sdk/go/protect-mcp-server`,
  typescript: `${DOCS_BASE}/sdk/typescript`,
};

function normalizePath(path: string): string {
  const p = path.trim();
  if (!p) return "";
  return p.startsWith("/") ? p : `/${p}`;
}

/**
 * Setup step: run the protected server, put it where clients can reach it, and
 * tell AuthSec that URL. The Resource URI built from it is what every token is
 * issued for, so the deployed address must match it exactly.
 */
export function DeployServerStep({
  number,
  application,
  language,
}: {
  number: number;
  application: ResourceServer;
  language: IntegrationLanguage;
}) {
  const [updateRS, { isLoading: saving }] = useUpdateResourceServerMutation();
  const [baseUrl, setBaseUrl] = useState(application.public_base_url);
  const [path, setPath] = useState(application.protected_base_path || "/mcp");

  // Follow the saved values when the application reloads.
  useEffect(() => {
    setBaseUrl(application.public_base_url);
    setPath(application.protected_base_path || "/mcp");
  }, [application.public_base_url, application.protected_base_path]);

  const run = RUN[language];
  const nextUri = computeResourceURI(baseUrl, path);
  const changed = baseUrl.trim().replace(/\/+$/, "") !== application.public_base_url.replace(/\/+$/, "") || normalizePath(path) !== (application.protected_base_path || "/mcp");
  const urlError = (() => {
    try {
      const u = new URL(baseUrl.trim());
      const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
      if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) return "Use an https:// address (http:// only for localhost).";
      if (u.pathname !== "/" && u.pathname !== "") return "Put the path in Protected path, not in the base URL.";
      return null;
    } catch {
      return "Enter a full URL, like https://mcp.example.com";
    }
  })();

  const save = async () => {
    try {
      await updateRS({
        id: application.id,
        body: { public_base_url: baseUrl.trim().replace(/\/+$/, ""), protected_base_path: normalizePath(path) || "/mcp" },
      }).unwrap();
      toast.success("Server URL saved. Update AUTHSEC_RESOURCE_URI where the server runs: the settings above show the new value.");
    } catch (err) {
      const apiErr = err as { data?: { error?: string } };
      toast.error(apiErr?.data?.error ?? "Couldn't save the server URL.");
    }
  };

  return (
    <SetupStep number={number} title="Deploy your server" state="active">
      <p className="text-sm text-slate-600">
        Start the server with the settings from the previous step, then put it where AI clients can reach it. Agents find AuthSec through this
        server, so it has to be online before the check below can pass.
      </p>

      <div className="space-y-2">
        <p className="text-[13px] font-semibold text-slate-900">1. Start it</p>
        <CodeBlock code={run.command} language="bash" />
        {language === "typescript" ? (
          <p className="text-xs text-slate-500">Any way you run TypeScript works; the sample listens on port {run.port}.</p>
        ) : null}
      </div>

      <div className="space-y-2">
        <p className="text-[13px] font-semibold text-slate-900">2. Put it online</p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>
            <span className="font-medium text-slate-800">In production:</span> deploy it on your platform (container, VM, Kubernetes…) with the
            AUTHSEC_* values in its secret manager, behind HTTPS.
          </li>
          <li>
            <span className="font-medium text-slate-800">Testing from your laptop:</span> expose port {run.port} with a tunnel and use the https
            address it gives you.
          </li>
        </ul>
        <CodeBlock code={`ngrok http ${run.port}`} language="bash" />
      </div>

      <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
        <p className="flex items-center gap-2 text-[13px] font-semibold text-slate-900">
          <Globe className="size-4 text-slate-500" /> 3. Tell AuthSec where it is
        </p>
        <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
          <div className="space-y-1.5">
            <Label htmlFor="deploy-base">Public base URL</Label>
            <Input
              id="deploy-base"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://mcp.example.com"
              className="font-mono text-[12px]"
              autoComplete="off"
              aria-invalid={Boolean(urlError)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="deploy-path">Protected path</Label>
            <Input id="deploy-path" value={path} onChange={(e) => setPath(e.target.value)} placeholder="/mcp" className="font-mono text-[12px]" autoComplete="off" />
          </div>
        </div>
        {urlError ? <p className="text-xs text-red-600">{urlError}</p> : null}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-slate-50 px-3 py-2">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Resource URI</p>
            <p className="truncate font-mono text-[12.5px] text-slate-900">{nextUri || "—"}</p>
          </div>
          <Button size="sm" onClick={() => void save()} disabled={!changed || Boolean(urlError) || saving}>
            {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
            Save URL
          </Button>
        </div>
        <p className="flex gap-1.5 text-xs leading-5 text-slate-600">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
          The address your server is deployed on, this Resource URI and AUTHSEC_RESOURCE_URI must match exactly: scheme, host and path. Otherwise
          every call fails with invalid_audience, even with a valid token. Changing it here gives the app a new Resource URI, so update the server&apos;s
          settings too.
        </p>
      </div>

      <a
        href={DEPLOY_DOCS[language]}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 text-[13px] font-medium text-blue-600 hover:underline"
      >
        Protect and deploy guide
        <ExternalLink className="size-3.5" />
      </a>
    </SetupStep>
  );
}
