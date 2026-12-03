import config from "@/config";
import { GETTING_STARTED_DOCS, SDK_PROTECT_DOCS } from "@/lib/docs";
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

type IntegrationSnippet = {
  title: string;
  code: string;
};

type ResourceServerSDKContent = {
  intro: string[];
  snippets: IntegrationSnippet[];
};

// Every template below is the example from docs.authsec.dev/sdk/<lang>, word
// for word. The only changes are this application's MCP path and, where the
// docs example names scopes, this application's scope names. Keep them in step
// with the docs: the console is where most people copy this code from.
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
	cfg := authsec.FromEnv() // reads all AUTHSEC_* vars from step 2

	// Optional: a hand-curated manifest with suggested scopes. Omit it and the
	// SDK enumerates your tools automatically at startup (see the note below).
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
  return `# server.py
from fastapi import FastAPI
from mcp.server.fastmcp import FastMCP
${PY_IMPORT}
from dotenv import load_dotenv

mcp = FastMCP("my-server")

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
        ),
        ManifestTool(
            name="multiply_no",
            description="Multiply two numbers",
            input_schema={
                "type": "object",
                "properties": {"a": {"type": "number"}, "b": {"type": "number"}},
                "required": ["a", "b"],
            },
        ),
    ]

load_dotenv()
cfg = from_env()                       # reads all AUTHSEC_* env vars
cfg.tool_inventory_provider = my_tools # explicit manifest for the dashboard

app = FastAPI()
mount_mcp(app, "${mcpPath(server)}", mcp, cfg)       # ← the entire integration`;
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
        code: "pip install authsec-sdk",
      },
      {
        title: "server.py",
        code: PY_WRAP(server),
      },
      {
        title: "Run",
        code: "uvicorn server:app --host 0.0.0.0 --port 8000",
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

/**
 * What the coding-agent prompt says for each SDK. Every line follows the SDK's
 * protect-an-MCP-server guide (SDK_PROTECT_DOCS); keep them in step with it.
 */
type PromptProfile = {
  /** Runtime the SDK needs. */
  runtime: string;
  install: string;
  /** Oldest SDK release to accept. */
  minVersion: string;
  configure: string;
  /** How to put the SDK in front of the MCP route. */
  mount: string[];
  /** How the server's tools reach AuthSec's Tools tab. */
  tools: string;
  run: string;
  /** Behaviour that's specific to this SDK. */
  notes: string[];
  troubleshooting: Array<[symptom: string, fix: string]>;
};

const PROMPT_PROFILES: Record<IntegrationLanguage, (path: string) => PromptProfile> = {
  python: (path) => ({
    runtime: "Python 3.10 or newer",
    install: "pip install authsec-sdk fastapi uvicorn python-dotenv mcp",
    minVersion: "authsec-sdk 4.4.3",
    configure: "`cfg = from_env()` reads every AUTHSEC_* variable. Call `load_dotenv()` first if the project keeps its settings in a .env file.",
    mount: [
      `\`mount_mcp(app, "${path}", handler, cfg)\` on the FastAPI or Starlette app is the entire integration.`,
      "`handler` can be a FastMCP instance, an async request handler (`async def handler(request) -> Response`), or a full ASGI app wrapped with `wrap_asgi_handler(asgi_app)`.",
    ],
    tools:
      "When `handler` is a FastMCP instance you MUST set `cfg.tool_inventory_provider` to a function that returns a `ManifestTool` (name, description, input_schema, optional suggested_scopes) for every tool. Without it the server still runs, but logs `authsec manifest publish failed (non-fatal)` and no tools appear in AuthSec. Alternatively pass `rpc_handler=` to `mount_mcp` and the SDK lists the tools itself.",
    run: "uvicorn server:app --host 0.0.0.0 --port 8000   (use the project's own module and port)",
    notes: ["Permission changes made in AuthSec reach the running server within about 30 seconds. No redeploy needed."],
    troubleshooting: [
      ["Tools don't appear in AuthSec", "`tool_inventory_provider` isn't set, or the manifest publish failed. Look for `authsec manifest publish failed` in the startup log."],
      ["`remote_required` denies everything", "The server can't reach AuthSec. Failing closed is deliberate; check the network and the introspection credentials."],
    ],
  }),
  go: (path) => ({
    runtime: "Go 1.24 or newer",
    install: "go get github.com/authsec-ai/sdk-authsec/packages/go-sdk",
    minVersion: "github.com/authsec-ai/sdk-authsec/packages/go-sdk v0.3.1",
    configure: "`cfg := authsec.FromEnv()` reads every AUTHSEC_* variable. It only parses: `MountMCP` validates the config and returns an error that names any missing field.",
    mount: [
      `With net/http's \`*http.ServeMux\`: \`authsec.MountMCP(mux, "${path}", handler, cfg)\` registers the protected route and the metadata route. \`log.Fatal\` on its error.`,
      `Behind chi, gin or gorilla: \`rt, err := authsec.NewRuntime(cfg)\`, then \`router.Handle("${path}", rt.Wrap(handler))\` and \`router.Handle(authsec.BuildResourceMetadataPath(cfg.ResourceURI), rt.ProtectedResourceHandler())\`. Leaving out the metadata route breaks OAuth discovery.`,
    ],
    tools:
      "Usually nothing to do: at startup the SDK lists the tools itself with a synthetic tools/list against your un-wrapped handler. Set `cfg.ToolInventoryProvider` (returning `[]authsec.ManifestTool` with Name, Description, InputSchema, SuggestedScopes) only when that can't work (custom auth on initialize, a non-HTTP transport) or to suggest a scope per tool. Don't rename tool names: AuthSec maps permissions by name.",
    run: "go run .",
    notes: [
      "When the caller sent a token and a JSON-RPC body, a denial comes back in-band: HTTP 200 with a JSON-RPC error or a tools/call result with isError:true (codes -32003 for 403, -32001 for 401). That is expected, not a bug.",
      "Permission changes made in AuthSec reach the running server within about 5 minutes. No redeploy needed.",
    ],
    troubleshooting: [
      ["Startup fails with `policy fetch failed`", "Expected with `remote_required` before the app is launched in AuthSec. Finish launch, or during onboarding only use `AUTHSEC_POLICY_MODE=remote_with_local_fallback` with `AUTHSEC_TOOL_SCOPES_JSON`."],
      ["`MountMCP` returns an invalid-config error", "`cfg.Validate()` names the missing or invalid field."],
      ["The metadata path returns 404", "Use `authsec.BuildResourceMetadataPath(cfg.ResourceURI)`; for /mcp it is /.well-known/oauth-protected-resource/mcp."],
      ["A request with `Authorization: Bearer garbage` gets 200", "`MountMCP` isn't wrapping the route the client calls."],
    ],
  }),
  typescript: (path) => ({
    runtime: "Node 18 or newer",
    install: "npm install @authsec/sdk express",
    minVersion: "@authsec/sdk 4.4.3",
    configure: "`loadConfigFromEnv()` reads every AUTHSEC_* variable. It only parses: the runtime validates and throws an error that names any missing field.",
    mount: [
      `On Express: \`await mountMCP(app, { config: loadConfigFromEnv(), path: "${path}", tools: [...] })\`, after \`app.use(express.json())\` and before your own \`${path}\` route. It's async, so await it. It serves the metadata route, publishes the tools and installs the auth middleware.`,
      `Your \`app.post("${path}", ...)\` handler then only runs for authorized requests. Read the caller from \`(req as any).locals?.principal\` and use \`principal.subject\` (not \`principal.sub\`).`,
      "On Fastify, Koa or another host: `const runtime = await Runtime.create(loadConfigFromEnv())`; per request `await runtime.authorize(bearerToken, toolId)` and, when `!result.allowed`, reply with `result.denial.status` and the `result.denial.wwwAuthenticate` header. Serve the metadata at `buildResourceMetadataPath(cfg.resourceUri)`.",
    ],
    tools:
      "List every tool in the `tools` array of `mountMCP` (name, description, suggested_scopes). suggested_scopes are only hints for the admin; AuthSec decides the real permission.",
    run: "Start it the way the project already does (for example `npx tsx server.ts`); the docs example listens on 8080.",
    notes: [
      "Use the Runtime API (`mountMCP` / `Runtime`). Don't use the legacy `protectedByAuthSec` / `runMcpServerWithOAuth` API.",
      "Permission changes made in AuthSec reach the running server within about 5 minutes. No redeploy needed.",
    ],
    troubleshooting: [
      ["`mountMCP` throws at startup", "The error names the missing field, or the first policy fetch failed: with `remote_required` that happens before the app is launched in AuthSec. Finish launch, or relax `AUTHSEC_POLICY_MODE` during onboarding only."],
      ["503 policy_unavailable", "The server can't reach AuthSec. Check outbound network access and the introspection credentials."],
      ["npm complains about crypto or fetch", "Node is older than 18."],
    ],
  }),
};

/** A Markdown list of `- item` lines. */
const bullets = (items: string[]) => items.map((item) => `- ${item}`).join("\n");

/**
 * The prompt for "Coding agent · fastest" on Setup: everything a coding agent
 * needs to add the chosen SDK to an existing MCP server, with this
 * application's real values, the docs example, and how to check the result.
 * The secret is never included; it comes from the Setup page's settings.
 */
export function buildIntegrationPrompt(language: IntegrationLanguage, server: ResourceServer): string {
  const label = INTEGRATION_LANGUAGE_LABELS[language];
  const path = server.protected_base_path || "/mcp";
  const profile = PROMPT_PROFILES[language](path);
  const docsUrl = SDK_PROTECT_DOCS[language];
  const metadataURL = computeMetadataURL(server.resource_uri);
  const mcpURL = computeMcpEndpointURL(server);
  const scopes = getDeclaredScopes(server);
  const example = buildSDKContent(language, server).snippets.find((s) => s.title !== "Install" && s.title !== "Run");
  const fence = language === "typescript" ? "typescript" : language;

  return `# Add AuthSec to this ${label} MCP server

You are adding AuthSec to the existing MCP server in this project. AuthSec's ${label} SDK wraps the MCP endpoint: it validates OAuth tokens, checks each tool call against permissions set in AuthSec, and publishes the server's metadata and tool list. The tool code itself should not change.

## Read first
These docs are the source of truth. Follow them over anything you remember.
- ${label} SDK guide: ${docsUrl}
- Getting started: ${GETTING_STARTED_DOCS}

## This application
- Name: ${server.name}
- Resource URI: ${server.resource_uri}
- MCP endpoint: ${mcpURL}
- Metadata URL the SDK will serve: ${metadataURL}
- AuthSec issuer: ${computeOAuthIssuerURL()}
- Permissions (scopes) defined in AuthSec: ${scopes.length > 0 ? scopes.join(", ") : "none yet"}

## Steps
1. Find the server's entry point and its MCP route (${path}). Keep the project's structure; change only what the integration needs.
2. Install the SDK (needs ${profile.runtime}; use ${profile.minVersion} or newer):
   ${profile.install}
3. Load the settings: ${profile.configure} The values come from the AuthSec Setup page ("Add your settings"). Never hard-code or commit AUTHSEC_INTROSPECTION_CLIENT_SECRET.
4. Put the SDK in front of the MCP route:
${profile.mount.map((line) => `   - ${line}`).join("\n")}
5. Tell AuthSec about the tools: ${profile.tools}
6. Remove any authorization the server did on its own: hard-coded scope lists or checks left over from examples (read, write, admin, tools:read, openid, *). AuthSec decides who can call which tool.
7. Run it: ${profile.run}

## Example from the docs
Adapt this to the project; don't paste it over working code.
\`\`\`${fence}
${example?.code ?? ""}
\`\`\`

## Rules
- Don't write token parsing, JWKS fetching, scope checks, WWW-Authenticate headers or the /.well-known metadata route yourself. The SDK does all of it.
- AUTHSEC_RESOURCE_URI must be exactly ${server.resource_uri} (scheme, host and path), and the server must be reachable there. Any difference makes every call fail with invalid_audience.
- Never forward the AuthSec token to another API. Keep upstream credentials on the server.
- Keep AUTHSEC_POLICY_MODE=remote_required (fail closed) and AUTHSEC_VALIDATION_MODE=jwt_and_introspect in production.
${bullets(profile.notes)}

## Check your work
1. \`curl ${metadataURL}\` returns JSON whose "resource" is ${server.resource_uri}.
2. \`curl -i -X POST ${mcpURL} -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","method":"tools/list","id":1}'\` returns 401 with a WWW-Authenticate header.
3. The startup log shows no "manifest publish failed".
Then tell me to run "Check it's protected" on the AuthSec Setup page.

## If something fails
${bullets([
  ["401 even with a fresh token", `AUTHSEC_RESOURCE_URI doesn't exactly match ${server.resource_uri}.`] as [string, string],
  ...profile.troubleshooting,
  ["Every tool call is denied (403)", "Expected until the tools are mapped and default access is on in AuthSec (Tools and Access tabs)."] as [string, string],
].map(([symptom, fix]) => `${symptom}: ${fix}`))}

When you're done, list the files you changed and anything I still need to do (set the AUTHSEC_* variables where the server runs, deploy it).`;
}
