import { useEffect, useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { toast } from "react-hot-toast";

import { useUpdateResourceServerMutation, type ResourceServer } from "@/app/api/resourceServersApi";
import { Button } from "@/components/ui/button";
import { CodeBlock } from "@/components/ui/code-block";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DOCS_BASE } from "@/lib/docs";

import { computeResourceURI, type IntegrationLanguage } from "../../resource-servers/resource-server-utils";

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

/** Why this base URL can't be saved, or null. */
function baseUrlProblem(value: string): string | null {
  try {
    const u = new URL(value.trim());
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
    if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) return "Use an https:// address (http:// only works for localhost).";
    if (u.pathname !== "/" && u.pathname !== "") return "Put only the address here, and the path (like /mcp) in Path.";
    return null;
  } catch {
    return "Enter a full address, like https://mcp.example.com";
  }
}

/**
 * Step 3's body: deploy the code so the address given at Create answers. That
 * address is shown as text, not asked for again; "Address changed?" opens the
 * fields for when it really moves (a new domain, a tunnel URL that changed).
 * The resource URI built from it is what every token is issued for, so it must
 * match AUTHSEC_RESOURCE_URI where the server runs.
 */
export function DeployServerStep({ application, language }: { application: ResourceServer; language: IntegrationLanguage }) {
  const [updateRS, { isLoading: saving }] = useUpdateResourceServerMutation();
  const [baseUrl, setBaseUrl] = useState(application.public_base_url);
  const [path, setPath] = useState(application.protected_base_path || "/mcp");
  const savedUri = application.resource_uri || computeResourceURI(application.public_base_url, application.protected_base_path || "/mcp");
  const [editing, setEditing] = useState(!application.public_base_url);

  // Follow the saved values when the application reloads.
  useEffect(() => {
    setBaseUrl(application.public_base_url);
    setPath(application.protected_base_path || "/mcp");
  }, [application.public_base_url, application.protected_base_path]);

  const run = RUN[language];
  const nextUri = computeResourceURI(baseUrl, path);
  const changed =
    baseUrl.trim().replace(/\/+$/, "") !== application.public_base_url.replace(/\/+$/, "") ||
    normalizePath(path) !== (application.protected_base_path || "/mcp");
  const urlError = baseUrlProblem(baseUrl);

  const save = async () => {
    try {
      await updateRS({
        id: application.id,
        body: { public_base_url: baseUrl.trim().replace(/\/+$/, ""), protected_base_path: normalizePath(path) || "/mcp" },
      }).unwrap();
      setEditing(false);
      toast.success("Address saved. Update AUTHSEC_RESOURCE_URI where your server runs (step 2 shows the new value).");
    } catch (err) {
      const apiErr = err as { data?: { error?: string } };
      toast.error(apiErr?.data?.error ?? "Couldn't save the address.");
    }
  };

  return (
    <>
      <div className="space-y-1.5">
        <p className="text-sm text-slate-600">Deploy your code, with the settings from step 2, so this address answers:</p>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
          <p className="min-w-0 font-mono text-[13px] break-all text-slate-900">{savedUri || "No address yet"}</p>
          {editing ? null : (
            <button
              type="button"
              onClick={() => setEditing(true)}
              aria-expanded={false}
              aria-controls="deploy-address-fields"
              className="shrink-0 text-[13px] font-medium text-blue-700 hover:underline"
            >
              Address changed?
            </button>
          )}
        </div>
        <p className="text-xs text-slate-500">You gave this address when you created the app. Apps connect here, and AuthSec checks it in the next step.</p>
      </div>

      {editing ? (
        <div id="deploy-address-fields" className="space-y-3 rounded-lg border border-slate-200 p-4">
          <p className="text-[13px] font-semibold text-slate-900">Change the address</p>
          <div className="grid gap-3 sm:grid-cols-[1fr_160px]">
            <div className="space-y-1.5">
              <Label htmlFor="deploy-base">Public address</Label>
              <Input
                id="deploy-base"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://mcp.example.com"
                className="font-mono text-[12px]"
                autoComplete="off"
                aria-invalid={Boolean(urlError)}
                aria-describedby={urlError ? "deploy-base-error" : undefined}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="deploy-path">Path</Label>
              <Input id="deploy-path" value={path} onChange={(e) => setPath(e.target.value)} placeholder="/mcp" className="font-mono text-[12px]" autoComplete="off" />
            </div>
          </div>
          {urlError ? (
            <p id="deploy-base-error" className="text-xs text-red-600">
              {urlError}
            </p>
          ) : null}
          <p className="text-[12px] text-slate-500">
            New address: <span className="font-mono text-slate-800">{nextUri || "—"}</span>
          </p>
          <p className="text-xs text-amber-700">
            Apps that already connected must reconnect, and <span className="font-mono">AUTHSEC_RESOURCE_URI</span> where your server runs must change
            to match.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            {application.public_base_url ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setBaseUrl(application.public_base_url);
                  setPath(application.protected_base_path || "/mcp");
                  setEditing(false);
                }}
              >
                Cancel
              </Button>
            ) : null}
            <Button size="sm" onClick={() => void save()} disabled={!changed || Boolean(urlError) || saving}>
              {saving ? <Loader2 className="size-3.5 animate-spin" /> : null}
              Save address
            </Button>
          </div>
        </div>
      ) : null}

      <div className="space-y-2">
        <p className="text-[13px] font-semibold text-slate-900">Start it</p>
        <CodeBlock code={run.command} language="bash" />
        <p className="text-xs text-slate-500">Run this wherever you host it (Render, Fly, a VM, Kubernetes…), with the settings in its secret manager.</p>
      </div>

      <details className="group rounded-lg border border-slate-200 bg-slate-50/60 px-4 py-3">
        <summary className="cursor-pointer list-none text-[13px] font-medium text-slate-800 select-none [&::-webkit-details-marker]:hidden">
          Testing on your laptop? <span className="text-blue-700 group-open:hidden">Use a tunnel</span>
        </summary>
        <div className="mt-3 space-y-2 text-sm text-slate-600">
          <p>
            A tunnel gives the server on your machine a public https address. Run this, then use{" "}
            <button type="button" onClick={() => setEditing(true)} className="font-medium text-blue-700 hover:underline">
              Address changed?
            </button>{" "}
            to save the https address it prints, since it differs from the one above.
          </p>
          <CodeBlock code={`ngrok http ${run.port}`} language="bash" />
        </div>
      </details>

      <a
        href={DEPLOY_DOCS[language]}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 text-[13px] font-medium text-blue-700 hover:underline"
      >
        Deploy guide
        <ExternalLink className="size-3.5" aria-hidden />
      </a>
    </>
  );
}
