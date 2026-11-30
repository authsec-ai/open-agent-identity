/**
 * Explanations for the Create application page, in the same spirit as the
 * service account and agent wizards: how protection works, the code the MCP
 * server will run (previewed live from the form), and the docs for each part.
 */

import { useState } from "react";
import { BookOpen, Code2, ExternalLink, Workflow } from "lucide-react";

import type { ResourceServer } from "@/app/api/resourceServersApi";
import { DOCS, DOCS_BASE } from "@/lib/docs";
import { Button } from "@/components/ui/button";
import { DrawerBody, DrawerHeader } from "@/components/console/detail";
import { RightDrawer } from "@/components/primitives/RightDrawer";

import { SampleCode } from "../../identity-wizards/components/SampleCode";
import type { SnippetLanguage } from "../../identity-wizards/docs";
import type { Snippet } from "../../identity-wizards/snippets";
import {
  buildEnvSnippet,
  buildSDKContent,
  computeOAuthIssuerURL,
  type IntegrationLanguage,
} from "../../resource-servers/resource-server-utils";
import { ShowMeHowButton } from "../../tutorial/show-me/ShowMeHow";
import type { ShowMeContext } from "../../tutorial/show-me/demoRun";

/** The docs pages the code below is taken from. */
const SDK_DOCS: Record<SnippetLanguage, string> = {
  go: `${DOCS_BASE}/sdk/go/protect-mcp-server`,
  typescript: `${DOCS_BASE}/sdk/typescript`,
  python: `${DOCS_BASE}/sdk/python/protect-mcp-server`,
};

const LANGS: Array<{ id: IntegrationLanguage; label: string }> = [
  { id: "go", label: "Go" },
  { id: "typescript", label: "TypeScript" },
  { id: "python", label: "Python" },
];

/** Snippets titled like this are terminal commands; the rest are files. */
const COMMANDS = new Set(["Install", "Run"]);

const FLOW = [
  <>An AI client such as Claude, Cursor or VS Code calls your MCP server at its <b>Resource URI</b>.</>,
  <>Without a token, the AuthSec SDK on your server answers <b>401</b> and points the client to AuthSec.</>,
  <>The person signs in to AuthSec and gets a token issued for <b>this Resource URI only</b>.</>,
  <>On every call the SDK checks the token and the tool's <b>scope</b>. Calls show up on the Activity tab.</>,
];

export function HowProtectionWorks() {
  return (
    <div className="rail-card">
      <h3 className="rail-title flex items-center gap-1.5">
        <Workflow className="icon-sm" aria-hidden /> How protection works
      </h3>
      <p className="text-[12px] text-(--color-text-muted)">
        Your server keeps its tools. AuthSec decides who may call them, and the SDK enforces it.
      </p>
      <div className="steps">
        {FLOW.map((text, i) => (
          <div className="step" key={i}>
            <span className="step-n">{i + 1}</span>
            <span className="step-text">{text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

interface CodePreviewProps {
  name: string;
  resourceUri: string;
  protectedPath: string;
  scopes: string[];
}

function previewServer({ name, resourceUri, protectedPath, scopes }: CodePreviewProps): ResourceServer {
  return {
    id: "<application id>",
    name: name.trim() || "My MCP Server",
    resource_uri: resourceUri,
    protected_base_path: protectedPath || "/mcp",
    scopes_supported: scopes,
  } as ResourceServer;
}

/** "Show me how it's done" for this server: the same server.py and .env as View code. */
function serverDemoContext(props: CodePreviewProps): ShowMeContext {
  const server = previewServer(props);
  const serverPy = buildSDKContent("python", server).snippets.find((p) => p.title === "server.py")?.code ?? "";
  return {
    kind: "application",
    name: server.name,
    clientId: "",
    appName: server.name,
    resourceUri: server.resource_uri,
    scopes: props.scopes,
    issuer: computeOAuthIssuerURL(),
    files: [
      { name: "server.py", language: "python", code: serverPy },
      { name: ".env", language: "dotenv", code: buildEnvSnippet(server, null, "dotenv") },
    ],
  };
}

function previewSnippets(props: CodePreviewProps): Snippet[] {
  const server = previewServer(props);

  const code: Snippet[] = LANGS.map(({ id, label }) => {
    const parts = buildSDKContent(id, server).snippets;
    const blocks = parts.map((p) =>
      COMMANDS.has(p.title) ? { language: "bash", code: p.code } : { title: p.title, language: id, code: p.code },
    );
    return { id, label, language: id, code: parts.map((p) => p.code).join("\n\n"), blocks };
  });
  // Every sample reads its settings from these variables.
  const env: Snippet = { id: "env", label: ".env", language: "dotenv", title: ".env", code: buildEnvSnippet(server, null, "dotenv") };
  return [...code, env];
}

/** The server-side code, filled in from the form as it is typed. */
export function ProtectCodePreview(props: CodePreviewProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <ShowMeHowButton context={serverDemoContext(props)} size="sm" />
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
          <Code2 className="size-3.5" />
          View code
        </Button>
      </div>

      <RightDrawer
        open={open}
        onClose={() => setOpen(false)}
        width={720}
        ariaTitle="The code your server will run"
        ariaDescription="SDK sample code for this application"
      >
        <DrawerHeader
          title="The code your server will run"
          subtitle="The SDK example from the AuthSec docs, filled in with this form."
        />
        <DrawerBody>
          <SampleCode
            intro={
              <>
                The code reads its settings from the <span className="font-mono">.env</span> tab. After you
                create the application, the Setup step shows the same code with the real ID and one-time
                introspection secret.
              </>
            }
            docsHref={DOCS.setupApplication}
            docsLabel="Protect it with the SDK"
            snippets={previewSnippets(props)}
            sdkDocs={SDK_DOCS}
          />
        </DrawerBody>
      </RightDrawer>
    </>
  );
}

const DOC_LINKS: Array<{ href: string; label: string; hint: string }> = [
  { href: DOCS.registerApplication, label: "Register an application", hint: "What each field on this page means" },
  { href: DOCS.setupApplication, label: "Protect it with the SDK", hint: "The next step, after Create" },
  { href: DOCS.scopes, label: "What are scopes?", hint: "How the access vocabulary works" },
  { href: DOCS.rolesAndAccess, label: "Roles and access", hint: "Turn scopes into permissions" },
  { href: DOCS.testApplication, label: "Test the application", hint: "Check the sign-in end to end" },
];

export function CreateApplicationDocs() {
  return (
    <div className="rail-card">
      <h3 className="rail-title flex items-center gap-1.5">
        <BookOpen className="icon-sm" aria-hidden /> Learn more
      </h3>
      <ul className="space-y-2.5">
        {DOC_LINKS.map((d) => (
          <li key={d.href}>
            <a
              href={d.href}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[13px] font-medium text-(--color-primary) hover:underline"
            >
              {d.label}
              <ExternalLink className="size-3" />
            </a>
            <p className="text-[12px] text-(--color-text-muted)">{d.hint}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
