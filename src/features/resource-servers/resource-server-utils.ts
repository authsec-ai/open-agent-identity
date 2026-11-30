import config from "@/config";
import type {
  CreateResourceServerRequest,
  ResourceServer,
} from "@/app/api/resourceServersApi";

const PROTECTED_RESOURCE_PREFIX = "/.well-known/oauth-protected-resource";

export type ResourceServerFormState = {
  name: string;
  public_base_url: string;
  protected_base_path: string;
  scopes_supported: string;
  registration_modes: string;
  active: boolean;
  /** Catalog id of the scope preset selected on Create. `null` / `"blank"` for no preset. */
  scope_preset_id: string | null;
  /** When true, the access policy is activated immediately with a default role. */
  default_access_enabled: boolean;
};

export type ResourceServerSecretState = {
  value: string;
  source: "created" | "rotated";
  resourceServerId?: string;
};

export type IntegrationLanguage = "go" | "typescript" | "python";

export const INTEGRATION_LANGUAGE_LABELS: Record<IntegrationLanguage, string> = {
  go: "Go",
  typescript: "TypeScript",
  python: "Python",
};

export type EnvShell = "dotenv" | "bash" | "pwsh" | "cmd";

export const ENV_SHELL_LABELS: Record<EnvShell, string> = {
  dotenv: ".env file",
  bash: "macOS / Linux (bash · zsh)",
  pwsh: "Windows · PowerShell",
  cmd: "Windows · CMD",
};

const ENV_SECRET_PLACEHOLDER = "<paste the one-time introspection secret>";
const ENV_UPSTREAM_PLACEHOLDER_GENERIC =
  "<your upstream service credential, if this MCP calls an external API>";

export const DEFAULT_FORM: ResourceServerFormState = {
  name: "",
  public_base_url: "",
  protected_base_path: "/mcp",
  scopes_supported: "",
  registration_modes: "dcr\nprereg\ncimd",
  active: true,
  // Default to the recommended preset; operator can switch on Create.
  scope_preset_id: "read_write",
  // Closed by default — operator opts in on the Access tab.
  default_access_enabled: false,
};

export function parseLines(value: string): string[] {
  return value
    .split(/\r?\n|,/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function summarizeList(items: string[], max = 2): string {
  if (items.length === 0) return "None";
  if (items.length <= max) return items.join(", ");
  return `${items.slice(0, max).join(", ")} +${items.length - max}`;
}

export function formatTimestamp(value?: string): string {
  if (!value || value === "0001-01-01T00:00:00Z") return "Not recorded";
  return new Date(value).toLocaleString();
}

export type ResourceServerReadinessItem = {
  key: "configured" | "discovered" | "default_access" | "client_ready" | "validated";
  label: string;
  ready: boolean;
};

export function getDeclaredScopes(server: Pick<ResourceServer, "scopes_supported">): string[] {
  return Array.isArray(server.scopes_supported) ? server.scopes_supported : [];
}

export function computeResourceURI(
  publicBaseURL: string,
  protectedBasePath: string,
): string {
  const base = publicBaseURL.trim().replace(/\/$/, "");
  const path = protectedBasePath.trim() || "/mcp";
  return base ? `${base}${path.startsWith("/") ? path : `/${path}`}` : path;
}

export function computeMetadataPath(resourceURI: string): string {
  try {
    const parsed = new URL(resourceURI);
    const path = parsed.pathname.replace(/\/+$/, "");
    if (!path || path === "/") {
      return PROTECTED_RESOURCE_PREFIX;
    }
    return `${PROTECTED_RESOURCE_PREFIX}${path.startsWith("/") ? path : `/${path}`}`;
  } catch {
    return PROTECTED_RESOURCE_PREFIX;
  }
}

export function computeMetadataURL(resourceURI: string): string {
  try {
    const parsed = new URL(resourceURI);
    return `${parsed.origin}${computeMetadataPath(resourceURI)}`;
  } catch {
    return computeMetadataPath(resourceURI);
  }
}

export function computeMcpEndpointURL(server: ResourceServer): string {
  return server.resource_uri || computeResourceURI(server.public_base_url, server.protected_base_path);
}

export function computeOAuthIssuerURL(): string {
  return config.VITE_OAUTH_BASE_URL.replace(/\/+$/, "");
}

export function computeAuthSecAPIOrigin(): string {
  return config.VITE_API_URL.replace(/\/+$/, "");
}

export function computeJwksURL(): string {
  return `${computeAuthSecAPIOrigin()}/oauth/jwks`;
}

export function computeIntrospectionURL(): string {
  return `${computeAuthSecAPIOrigin()}/oauth/introspect`;
}

export function computeResourceServerRegistryURL(): string {
  return `${computeAuthSecAPIOrigin()}/authsec/resource-servers`;
}

export function computeAuthorizeURL(): string {
  return `${computeOAuthIssuerURL()}/oauth/authorize`;
}

export function computeTokenURL(): string {
  return `${computeAuthSecAPIOrigin()}/oauth/token`;
}

export function buildReadinessItems(server: ResourceServer): ResourceServerReadinessItem[] {
  return [
    {
      key: "configured",
      label: "Configured",
      ready: Boolean(server.active && server.resource_uri),
    },
    {
      key: "discovered",
      label: "Discovered",
      ready: Number(server.last_successful_generation || 0) > 0,
    },
    {
      key: "default_access",
      label: "Default Access",
      ready: Boolean(server.access_policy_enabled),
    },
    {
      key: "client_ready",
      label: "Client Ready",
      ready: Number(server.client_count || 0) > 0,
    },
    {
      key: "validated",
      label: "Validated",
      ready: server.last_validation_status === "passed",
    },
  ];
}

export function formFromServer(server: ResourceServer): ResourceServerFormState {
  return {
    name: server.name,
    public_base_url: server.public_base_url,
    protected_base_path: server.protected_base_path,
    scopes_supported: getDeclaredScopes(server).join("\n"),
    registration_modes: (server.registration_modes ?? []).join("\n"),
    active: server.active,
    // Existing servers don't surface preset metadata yet; default to null
    // so edit flows don't accidentally re-seed scopes.
    scope_preset_id: null,
    default_access_enabled: Boolean(server.access_policy_enabled),
  };
}

export function buildResourceServerPayload(
  form: ResourceServerFormState,
): CreateResourceServerRequest & { active?: boolean } {
  const preset =
    form.scope_preset_id && form.scope_preset_id !== "blank"
      ? form.scope_preset_id
      : null;
  return {
    name: form.name.trim(),
    public_base_url: form.public_base_url.trim(),
    protected_base_path: form.protected_base_path.trim() || "/mcp",
    scopes_supported: parseLines(form.scopes_supported),
    registration_modes: parseLines(form.registration_modes),
    active: form.active,
    scope_preset_id: preset,
    default_access_enabled: form.default_access_enabled,
  };
}

export function buildScopeCleanupInstruction(server: ResourceServer): string {
  const scopes = getDeclaredScopes(server);
  const canonicalScopeList =
    scopes.length > 0
      ? scopes.map((scope) => `- ${scope}`).join("\n")
      : "- Use only the AuthSec scopes shown in the Application Scopes tab.";

  return `Remove or replace all hardcoded MCP/OAuth authorization scopes in this server.

AuthSec is the source of truth for authorization. Do not enforce local legacy scopes such as read, write, admin, tools.read, tools.write, tools:read, tools:write, openid, profile, email, offline_access, default, all, or *.

Use only these AuthSec canonical scopes for this application:
${canonicalScopeList}

The MCP server should define tools and execute tools. AuthSec defines access.
Validate AuthSec-issued access tokens and check the canonical scopes above. Ignore or delete any predefined scope list that came from the MCP framework, examples, or old server code.`;
}

type IntegrationSnippet = {
  title: string;
  code: string;
};

type ResourceServerSDKContent = {
  intro: string[];
  snippets: IntegrationSnippet[];
};

// Every template below is the example from docs.authsec.dev/sdk/<lang>, with
// this application's path and scope names filled in. Keep them in step with
// the docs: the console is where most people copy this code from.
//   Go:         https://docs.authsec.dev/sdk/go/protect-mcp-server
//   Python:     https://docs.authsec.dev/sdk/python/protect-mcp-server
//   TypeScript: https://docs.authsec.dev/sdk/typescript (Runtime API)
// Configuration comes from the AUTHSEC_* variables (buildEnvSnippet).

/** Two of this application's scopes for the example tools' suggested scopes. */
function exampleScopes(server: ResourceServer): [string, string] {
  const scopes = getDeclaredScopes(server);
  const read = scopes.find((s) => s.endsWith(":tools:read")) ?? scopes[0] ?? "my_mcp:tools:read";
  const write = scopes.find((s) => s.endsWith(":tools:write")) ?? scopes[1] ?? read;
  return [read, write];
}

const mcpPath = (server: ResourceServer) => server.protected_base_path || "/mcp";

const GO_IMPORT = `import (
	"encoding/json"
	"log"
	"net/http"

	authsec "github.com/authsec-ai/sdk-authsec/packages/go-sdk"
)`;

const GO_WRAP = (server: ResourceServer) => {
  const [read, write] = exampleScopes(server);
  return `// server.go — go run .
package main

${GO_IMPORT}

func main() {
	cfg := authsec.FromEnv() // reads all AUTHSEC_* vars

	// Optional: a hand-curated manifest with suggested scopes. Omit it and the
	// SDK enumerates your tools automatically at startup.
	cfg.ToolInventoryProvider = func() ([]authsec.ManifestTool, error) {
		return []authsec.ManifestTool{
			{
				Name:            "add_no",
				Description:     "Add two numbers",
				InputSchema:     json.RawMessage(\`{"type":"object","properties":{"a":{"type":"number"},"b":{"type":"number"}},"required":["a","b"]}\`),
				SuggestedScopes: []string{"${read}"},
			},
			{
				Name:            "multiply_no",
				Description:     "Multiply two numbers",
				InputSchema:     json.RawMessage(\`{"type":"object","properties":{"a":{"type":"number"},"b":{"type":"number"}},"required":["a","b"]}\`),
				SuggestedScopes: []string{"${write}"},
			},
		}, nil
	}

	mux := http.NewServeMux()
	if err := authsec.MountMCP(mux, "${mcpPath(server)}", http.HandlerFunc(mcpHandler), cfg); err != nil {
		log.Fatal(err) // returns an error only on an invalid config
	}

	log.Printf("listening on :8000 — resource_uri=%s", cfg.ResourceURI)
	log.Fatal(http.ListenAndServe(":8000", mux))
}

// mcpHandler is a minimal MCP JSON-RPC handler. Real servers use an MCP
// framework; this shows the SDK wraps any plain http.Handler.
func mcpHandler(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ID     json.RawMessage \`json:"id"\`
		Method string          \`json:"method"\`
		Params struct {
			Name      string             \`json:"name"\`
			Arguments map[string]float64 \`json:"arguments"\`
		} \`json:"params"\`
	}
	_ = json.NewDecoder(r.Body).Decode(&req)
	w.Header().Set("Content-Type", "application/json")
	reply := func(result any) {
		_ = json.NewEncoder(w).Encode(map[string]any{"jsonrpc": "2.0", "id": req.ID, "result": result})
	}

	switch req.Method {
	case "tools/list":
		reply(map[string]any{"tools": []map[string]any{
			{"name": "add_no", "description": "Add two numbers"},
			{"name": "multiply_no", "description": "Multiply two numbers"},
		}})
	case "tools/call":
		a, b := req.Params.Arguments["a"], req.Params.Arguments["b"]
		out := a + b
		if req.Params.Name == "multiply_no" {
			out = a * b
		}
		reply(map[string]any{"content": []map[string]any{{"type": "text", "text": jsonNumber(out)}}})
	default: // initialize, notifications/*, ping, …
		reply(map[string]any{"ok": true})
	}
}

func jsonNumber(f float64) string { b, _ := json.Marshal(f); return string(b) }`;
};

const TS_IMPORT = 'import { loadConfigFromEnv, mountMCP } from "@authsec/sdk";';

const TS_WRAP = (server: ResourceServer) => {
  const [read, write] = exampleScopes(server);
  const path = mcpPath(server);
  return `import express from "express";
${TS_IMPORT}

const app = express();
app.use(express.json());

await mountMCP(app, {
  config: loadConfigFromEnv(),
  path: "${path}",
  tools: [
    { name: "read_note", description: "Read a note", suggested_scopes: ["${read}"] },
    { name: "write_note", description: "Write a note", suggested_scopes: ["${write}"] },
  ],
});

// This handler only runs for requests that already passed auth + authorization.
app.post("${path}", (req, res) => {
  const principal = (req as any).locals?.principal;
  res.json({
    jsonrpc: "2.0",
    id: (req.body as any)?.id,
    result: { actor: principal?.subject },  // the token's \`sub\` claim
  });
});

app.listen(8080);`;
};

const PY_IMPORT = "from authsec_sdk import from_env, mount_mcp, ManifestTool";

const PY_WRAP = (server: ResourceServer) => {
  const [read, write] = exampleScopes(server);
  return `# server.py
from fastapi import FastAPI
from mcp.server.fastmcp import FastMCP
${PY_IMPORT}
from dotenv import load_dotenv

mcp = FastMCP("${server.name}")

@mcp.tool()
def add_no(a: float, b: float) -> float:
    return a + b

@mcp.tool()
def multiply_no(a: float, b: float) -> float:
    return a * b

def my_tools():
    return [
        ManifestTool(
            name="add_no",
            description="Add two numbers",
            input_schema={
                "type": "object",
                "properties": {"a": {"type": "number"}, "b": {"type": "number"}},
                "required": ["a", "b"],
            },
            suggested_scopes=["${read}"],
        ),
        ManifestTool(
            name="multiply_no",
            description="Multiply two numbers",
            input_schema={
                "type": "object",
                "properties": {"a": {"type": "number"}, "b": {"type": "number"}},
                "required": ["a", "b"],
            },
            suggested_scopes=["${write}"],
        ),
    ]

load_dotenv()
cfg = from_env()                       # reads all AUTHSEC_* env vars
cfg.tool_inventory_provider = my_tools # explicit manifest for the dashboard

app = FastAPI()
mount_mcp(app, "${mcpPath(server)}", mcp, cfg)       # ← the entire integration

# Run: uvicorn server:app --host 0.0.0.0 --port 8000`;
};

export function buildSDKContent(
  language: IntegrationLanguage,
  server: ResourceServer,
): ResourceServerSDKContent {
  const metadataURL = computeMetadataURL(server.resource_uri);
  const metadataPath = computeMetadataPath(server.resource_uri);
  const intro = [
    "AuthSec owns protected-resource metadata, OAuth discovery/challenges, token validation, RBAC-backed scope enforcement, and auditability.",
    "Your MCP server still owns tool registration, upstream service credentials, tool execution, and any domain-specific authorization logic beyond scope-to-tool gating.",
    "The access token presented to your MCP server is an AuthSec user token. It is not your upstream service credential and must not be forwarded to any upstream provider.",
    `For this protected resource, clients discover metadata at ${metadataURL}. Path-based resources use the alias-only route ${metadataPath}.`,
  ];

  if (language === "go") {
    return {
      intro,
      snippets: [
        {
          title: "Install",
          code: "go get github.com/authsec-ai/sdk-authsec/packages/go-sdk",
        },
        {
          title: "server.go",
          code: GO_WRAP(server),
        },
      ],
    };
  }

  if (language === "typescript") {
    return {
      intro,
      snippets: [
        {
          title: "Install",
          code: "npm install @authsec/sdk express",
        },
        {
          title: "server.ts",
          code: TS_WRAP(server),
        },
      ],
    };
  }

  return {
    intro,
    snippets: [
      {
        title: "Install",
        code: "pip install authsec-sdk fastapi uvicorn mcp python-dotenv",
      },
      {
        title: "server.py",
        code: PY_WRAP(server),
      },
    ],
  };
}

/**
 * Canonical AuthSec env-var block as an array of [key, value, comment?] tuples.
 * The shell only decides serialization — values come from here.
 */
export function getEnvPairs(
  server: Pick<ResourceServer, "id" | "resource_uri" | "name">,
  secret: string | null,
): Array<{ key: string; value: string; comment?: string }> {
  const secretValue = secret ?? ENV_SECRET_PLACEHOLDER;
  return [
    { key: "AUTHSEC_RESOURCE_SERVER_ID", value: server.id },
    { key: "AUTHSEC_RESOURCE_URI", value: server.resource_uri },
    { key: "AUTHSEC_RESOURCE_NAME", value: server.name },
    { key: "AUTHSEC_ISSUER", value: computeOAuthIssuerURL() },
    { key: "AUTHSEC_AUTHORIZATION_SERVER", value: computeAuthSecAPIOrigin() },
    { key: "AUTHSEC_JWKS_URL", value: computeJwksURL() },
    { key: "AUTHSEC_INTROSPECTION_URL", value: computeIntrospectionURL() },
    { key: "AUTHSEC_INTROSPECTION_CLIENT_ID", value: server.id },
    { key: "AUTHSEC_INTROSPECTION_CLIENT_SECRET", value: secretValue },
    { key: "AUTHSEC_INTROSPECTION_SECRET", value: secretValue },
    { key: "AUTHSEC_POLICY_MODE", value: "remote_required" },
    { key: "AUTHSEC_VALIDATION_MODE", value: "jwt_and_introspect" },
    { key: "AUTHSEC_PUBLISH_MANIFEST", value: "true" },
    // Optional — only set this if your MCP server calls an upstream API on
    // the user's behalf. Leave unset for AuthSec-only servers. Whatever you
    // name this var, this is NOT the AuthSec user token — keep upstream
    // credentials server-side and never forward AuthSec tokens upstream.
    {
      key: "UPSTREAM_API_TOKEN",
      value: ENV_UPSTREAM_PLACEHOLDER_GENERIC,
      comment:
        "Optional — only set this if your MCP server calls an upstream API on the user's behalf. NOT the AuthSec user token; keep upstream credentials server-side.",
    },
  ];
}

const ENV_HEADER_BY_SHELL: Record<EnvShell, string> = {
  dotenv: "# AuthSec — protected resource configuration",
  bash: "# AuthSec — paste into your bash / zsh shell",
  pwsh: "# AuthSec — paste into Windows PowerShell",
  cmd: "REM AuthSec — paste into Windows Command Prompt",
};

function escapePwshValue(value: string): string {
  return value.replace(/`/g, "``").replace(/"/g, '`"');
}

function serializeEnvPair(
  shell: EnvShell,
  key: string,
  value: string,
): string {
  switch (shell) {
    case "dotenv":
      return `${key}=${value}`;
    case "bash":
      return /[\s"'$`\\]/.test(value)
        ? `export ${key}='${value.replace(/'/g, "'\\''")}'`
        : `export ${key}=${value}`;
    case "pwsh":
      return `$Env:${key} = "${escapePwshValue(value)}"`;
    case "cmd":
      return `set ${key}=${value}`;
  }
}

function serializeComment(shell: EnvShell, comment: string): string {
  const lines = comment.match(/.{1,72}(\s|$)/g)?.map((l) => l.trim()) ?? [comment];
  const prefix = shell === "cmd" ? "REM " : "# ";
  return lines.map((line) => `${prefix}${line}`).join("\n");
}

/**
 * Serialize the canonical env pairs into the chosen shell flavor.
 */
export function buildEnvSnippet(
  server: Pick<ResourceServer, "id" | "resource_uri" | "name">,
  secret: string | null,
  shell: EnvShell,
): string {
  const pairs = getEnvPairs(server, secret);
  const lines: string[] = [ENV_HEADER_BY_SHELL[shell]];
  let upstreamCommentEmitted = false;
  for (const pair of pairs) {
    if (pair.comment && !upstreamCommentEmitted) {
      lines.push("");
      lines.push(serializeComment(shell, pair.comment));
      upstreamCommentEmitted = true;
    }
    lines.push(serializeEnvPair(shell, pair.key, pair.value));
  }
  return lines.join("\n");
}

/**
 * Best-effort default shell guess from the user's platform — used only as the
 * initial value of the URL-param-backed selector. The user can override.
 */
export function getOSDefaultShell(): EnvShell {
  if (typeof navigator === "undefined") return "bash";
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes("win")) return "pwsh";
  return "bash";
}

/** Per-language SDK terminology so the prompt body matches the language tab. */
type LanguagePromptProfile = {
  installLine: string;
  importGuidance: string;
  /** Sentence used in step 1 ("Use the ... SDK's ... as the canonical integration path"). */
  canonicalPathSentence: string;
  /** Validation-checklist line describing the default setup primitive. */
  validationDefaultPathLine: string;
  /** Language-specific deep-link under docs.authsec.dev. */
  sdkDocsURL: string;
};

const PROMPT_PROFILES: Record<IntegrationLanguage, LanguagePromptProfile> = {
  go: {
    installLine:
      "Install the SDK with: go get github.com/authsec-ai/sdk-authsec/packages/go-sdk",
    importGuidance: GO_IMPORT,
    canonicalPathSentence:
      "Use the Go SDK's `authsec.FromEnv()` for configuration and `authsec.MountMCP(mux, path, handler, cfg)` as the canonical integration path. Reach for `authsec.NewRuntime(cfg)` with `rt.Wrap` and `rt.ProtectedResourceHandler()` only when you must hand-wire an existing router. Do not hand-wire protected-resource metadata when the SDK can mount it.",
    validationDefaultPathLine:
      "the server uses `FromEnv` + `MountMCP` as the default setup path; use `NewRuntime` only for advanced manual router wiring",
    sdkDocsURL: "https://docs.authsec.dev/sdk/go/protect-mcp-server",
  },
  typescript: {
    installLine: "Install the SDK with: npm install @authsec/sdk express",
    importGuidance: TS_IMPORT,
    canonicalPathSentence:
      "Use the TypeScript SDK's Runtime API: `await mountMCP(app, { config: loadConfigFromEnv(), path, tools })` on an Express app is the canonical integration path. Use `Runtime.create(loadConfigFromEnv())` and `runtime.authorize(token, toolId)` only for other frameworks. Do not use the legacy `runMcpServerWithOAuth` / `protectedByAuthSec` API for new servers, and do not hand-wire protected-resource metadata or bearer challenges — the SDK emits them.",
    validationDefaultPathLine:
      "the server uses `loadConfigFromEnv` + `mountMCP` as the default setup path; never short-circuit it with raw HTTP plumbing",
    sdkDocsURL: "https://docs.authsec.dev/sdk/typescript",
  },
  python: {
    installLine: "Install the SDK with: pip install authsec-sdk",
    importGuidance: PY_IMPORT,
    canonicalPathSentence:
      "Use the Python SDK's `cfg = from_env()` for configuration and `mount_mcp(app, path, mcp, cfg)` on a FastAPI app as the canonical integration path. Do not hand-wire protected-resource metadata or bearer challenges — the SDK emits them.",
    validationDefaultPathLine:
      "the server uses `from_env` + `mount_mcp` as the default setup path; never short-circuit it with raw ASGI/WSGI plumbing",
    sdkDocsURL: "https://docs.authsec.dev/sdk/python/protect-mcp-server",
  },
};

export function buildIntegrationPrompt(
  language: IntegrationLanguage,
  server: ResourceServer,
): string {
  const metadataPath = computeMetadataPath(server.resource_uri);
  const metadataURL = computeMetadataURL(server.resource_uri);
  const mcpEndpointURL = computeMcpEndpointURL(server);
  const profile = PROMPT_PROFILES[language];

  return `You are integrating AuthSec into an MCP server in ${INTEGRATION_LANGUAGE_LABELS[language]}.

Authoritative references (read these first, then implement):
- Getting started: https://docs.authsec.dev/getting-started
- ${INTEGRATION_LANGUAGE_LABELS[language]} SDK guide: ${profile.sdkDocsURL}

Use these exact AuthSec and resource server values:
- Resource server name: ${server.name}
- Public base URL: ${server.public_base_url}
- Protected base path: ${server.protected_base_path}
- Resource URI: ${server.resource_uri}
- MCP endpoint URL: ${mcpEndpointURL}
- Metadata path: ${metadataPath}
- Metadata URL: ${metadataURL}
- AuthSec canonical scopes: ${getDeclaredScopes(server).join(", ") || "none configured yet"}
- Registration modes: ${(server.registration_modes ?? []).join(", ") || "none declared"}
- OAuth issuer: ${computeOAuthIssuerURL()}
- AuthSec API / SDK policy server: ${computeAuthSecAPIOrigin()}
- Authorization endpoint: ${computeAuthorizeURL()}
- Token endpoint: ${computeTokenURL()}
- JWKS endpoint: ${computeJwksURL()}
- Introspection endpoint: ${computeIntrospectionURL()}
- Resource server registry endpoint: ${computeResourceServerRegistryURL()}

SDK version (pin to this minor or newer — older versions have known
401-handling crashes when admins revoke access mid-session):
- TypeScript: @authsec/sdk ^4.4.3
- Python:     authsec-sdk ^4.4.3
- Go:         github.com/authsec-ai/sdk-authsec/packages/go-sdk v0.3.1 or newer

AuthSec responsibilities:
- Serve the authorization server for MCP OAuth and PAR-backed login flows
- Issue and validate user tokens
- Enforce RBAC and granted scopes
- Provide protected-resource metadata and bearer challenges through the SDK
- Maintain consent, auditability, and resource server registration

MCP server responsibilities:
- Keep upstream service credentials server-side only
- Execute the actual tools
- Use only AuthSec canonical scopes for tool checks
- Never forward AuthSec user tokens to any upstream system

Scope cleanup requirement:
${buildScopeCleanupInstruction(server)}

${profile.installLine}

Use this import baseline:
${profile.importGuidance}

Implement the integration in this order:
1. ${profile.canonicalPathSentence}
2. Configure the SDK through the AUTHSEC_* environment variables from the Setup page (issuer, authorization server, JWKS URL, introspection URL, resource server ID, resource URI, resource name, validation and policy mode, and the one-time introspection secret) and load them with the SDK's from-env helper.
3. Preserve existing non-AuthSec server behavior unless AuthSec mode is explicitly enabled.
4. Keep the upstream service credential separate from AuthSec tokens.
5. Expose the protected MCP path at ${server.protected_base_path} and let the SDK derive metadata from ${server.resource_uri}.
6. Treat ${metadataURL} as the discovery URL. For this path-based resource, the bare /.well-known/oauth-protected-resource path is not the canonical metadata route.
7. Verify unauthenticated requests receive a Bearer challenge pointing clients to AuthSec metadata.
8. Verify authenticated requests can only see tools permitted by granted scopes.

Validation checklist:
- tools/list hides unauthorized tools
- tools/call returns insufficient_scope for blocked tools
- the server emits protected-resource metadata at ${metadataURL}
- ${profile.validationDefaultPathLine}
- tokens are validated against AuthSec
- upstream provider calls still use server-side credentials only
- the configured resource URI remains ${server.resource_uri}

Known gotchas — these are bugs we have actually shipped and rolled back; do
not reintroduce them:

1. Never hand-build the WWW-Authenticate header. Always go through the SDK's
   buildWwwAuthenticate / build_www_authenticate helper. Older versions of
   the SDK (pre-4.4.3) had a sanitizer that stripped CR/LF/NUL but let
   non-ASCII bytes through. Hydra leaks smart quotes, U+00A0 non-breaking
   spaces, U+200B zero-width spaces, and emoji into error_description from
   localized error strings. Both Node's http.setHeader and ASGI/uvicorn
   reject those bytes — the throw escaped the handler and the MCP client
   got an HTML 500 error page instead of a clean 401 on revoke. The fix
   is in 4.4.3: printable-ASCII-only sanitizer plus a try/catch fallback
   to a minimal Bearer challenge.

2. Never let an upstream error body reach the client raw. If you catch a
   Hydra / introspection / JWKS error, log it server-side and respond with
   a structured JSON 401/403 — the SDK's denial helpers already do this.
   Surfacing raw HTML or stack traces over the MCP wire breaks every
   client at once.

3. Token revocation is server-side. When an admin clicks Revoke in the
   AuthSec UI, AuthSec marks oauth_consent_grants.revoked_at and calls
   Hydra to invalidate the consent session. The user's next request fails
   introspection (active=false) and your SDK responds 401. You do not need
   a local revocation list, a websocket, or a polling cache invalidation —
   the introspection round-trip is the source of truth. The scope-matrix
   TTL was lowered to 30 s in 4.4.2 specifically so revocation propagates
   without operator intervention.

4. Treat suspend as identical to revoke. When an end user is suspended,
   the scope resolver returns zero scopes for them, introspection returns
   active=false, and any in-flight tokens fail on their next call. Your
   server does not need a separate "is the user suspended" check — the
   401 path covers both.

5. AuthSec canonical scopes only. Tool authorization checks must compare
   against the scope strings listed above ("AuthSec canonical scopes"),
   not against role names, group names, or upstream provider scopes.
   Mixing these means a workspace admin's role change doesn't propagate
   to your tool checks.

6. The protected-resource metadata path is path-scoped. For a server at
   ${server.resource_uri}, the discovery URL is ${metadataURL}, NOT the
   bare /.well-known/oauth-protected-resource. Clients that look at the
   bare path will think there is no AuthSec protection.

7. Manifest publishing matters. The SDK publishes your tool manifest to
   AuthSec on startup so admins can see which tools exist and bind scopes
   to them. If you skip the manifest, scopes resolve correctly but admins
   cannot grant per-tool access in the UI — they only see the underlying
   scope strings.

8. The OAuth audience is the exact MCP endpoint resource_uri
   (${server.resource_uri}), including its protected path. It is not merely
   the public_base_url or origin. The SDK enforces this at introspection time;
   if you hand-rewrite aud, introspection returns active=false.


When in doubt, defer to ${profile.sdkDocsURL} and https://docs.authsec.dev/getting-started rather than improvising.

Generate production-grade integration code, not pseudocode.`;
}
