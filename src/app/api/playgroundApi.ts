import { baseApi } from "./baseApi";

/**
 * The Playground (backend: PLAYGROUND_ENABLED, controllers/platform/playground_controller.go).
 *
 * Every workspace gets a sandbox Notes MCP server hosted by AuthSec, a Notes
 * Assistant app, two test people (Sam, Alex) and a built-in agent that walks
 * the ID-JAG flow server-side. Its rows are marked is_sandbox and left out of
 * the workspace's own lists, so the Playground page is the only place they show.
 *
 * Every route returns 404 while the flag is off; the console then falls back
 * to the in-browser Tutorial-mode sample.
 */

export type PlaygroundPersonId = "sam" | "alex";
export type PlaygroundRoleName = "viewer" | "editor" | "admin" | "none";

export interface PlaygroundPerson {
  person: PlaygroundPersonId;
  name: string;
  email: string;
  password: string;
  role: PlaygroundRoleName;
}

export interface PlaygroundScope {
  scope: string;
  label: string;
  description: string;
  risk: "low" | "medium" | "high";
}

export interface PlaygroundTool {
  name: string;
  title: string;
  description: string;
  default_scope: string;
  /** The scopes the tool needs now; empty means nobody can call it. */
  scopes: string[] | null;
}

export interface PlaygroundConnectedAgent {
  client_id: string;
  name: string;
  status: string;
  registered_at: string;
}

export interface PlaygroundNote {
  id: string;
  title: string;
  body: string;
  created_by: string;
  created_at: string;
}

export interface PlaygroundState {
  notes_server: { id: string; name: string; url: string; metadata_url: string };
  assistant: { id: string; name: string; url: string };
  agent: { client_id: string; name: string; allowed: boolean };
  issuer: string;
  people: PlaygroundPerson[];
  scopes: PlaygroundScope[];
  roles: { name: Exclude<PlaygroundRoleName, "none">; scopes: string[] }[];
  tools: PlaygroundTool[];
  connected_agents: PlaygroundConnectedAgent[] | null;
  notes: PlaygroundNote[] | null;
  /** False when the server lacks XAA_NATIVE_SEALER, XAA_ISSUANCE or XAA_REDEMPTION: runs will fail at the ID-JAG step. */
  id_jag_ready: boolean;
  created_at: string;
}

export interface PlaygroundCall {
  id: string;
  at: string;
  client_id: string;
  client_name: string;
  person: string;
  method: string;
  tool: string;
  allowed: boolean;
  http_status: number;
  reason: string;
  scopes: string;
}

export const RUN_STEPS = ["sign_in", "id_jag", "token", "revoke"] as const;
export type RunStepName = (typeof RUN_STEPS)[number];

export interface RunStep {
  status: "done" | "failed";
  at: string;
  request?: Record<string, string>;
  http_status?: number;
  error?: string;
  error_description?: string;
  token_preview?: string;
  header?: Record<string, unknown>;
  claims?: Record<string, unknown>;
  scope?: string;
  asked_scope?: string;
  dropped_scopes?: string[];
}

export interface PlaygroundRun {
  id: string;
  person: PlaygroundPersonId;
  steps: Partial<Record<RunStepName, RunStep>>;
  has_token: boolean;
  expires_at: string;
  created_at: string;
}

export interface ToolCallResult {
  tool: string;
  request: unknown;
  http_status: number;
  www_authenticate?: string;
  response?: unknown;
  called_at: string;
  token_sent: boolean;
  token_scope?: string;
  /** The Notes server's own reason for a refusal, as the activity list shows it. */
  reason?: string;
}

const api = baseApi.enhanceEndpoints({ addTagTypes: ["Playground", "PlaygroundActivity", "PlaygroundRun"] });

export const playgroundApi = api.injectEndpoints({
  endpoints: (builder) => ({
    /** Creates the Playground on first visit. 404 = switched off on this server. */
    getPlayground: builder.query<PlaygroundState, void>({
      query: () => "/authsec/playground",
      providesTags: ["Playground"],
    }),
    resetPlayground: builder.mutation<PlaygroundState, void>({
      query: () => ({ url: "/authsec/playground/reset", method: "POST" }),
      invalidatesTags: ["Playground", "PlaygroundActivity", "PlaygroundRun"],
    }),
    setPlaygroundRole: builder.mutation<{ person: string; role: string }, { person: PlaygroundPersonId; role: PlaygroundRoleName }>({
      query: ({ person, role }) => ({ url: `/authsec/playground/people/${person}/role`, method: "PUT", body: { role } }),
      invalidatesTags: ["Playground"],
    }),
    setPlaygroundToolScope: builder.mutation<{ tool: string; scope: string }, { tool: string; scope: string }>({
      query: ({ tool, scope }) => ({ url: `/authsec/playground/tools/${encodeURIComponent(tool)}/scope`, method: "PUT", body: { scope } }),
      invalidatesTags: ["Playground"],
    }),
    setPlaygroundAgentAccess: builder.mutation<{ allowed: boolean }, boolean>({
      query: (allowed) => ({ url: "/authsec/playground/agent-access", method: "PUT", body: { allowed } }),
      invalidatesTags: ["Playground"],
    }),
    approvePlaygroundAgent: builder.mutation<unknown, string>({
      query: (clientId) => ({ url: `/authsec/playground/agents/${encodeURIComponent(clientId)}/approve`, method: "POST" }),
      invalidatesTags: ["Playground"],
    }),
    removePlaygroundAgent: builder.mutation<void, string>({
      query: (clientId) => ({ url: `/authsec/playground/agents/${encodeURIComponent(clientId)}`, method: "DELETE" }),
      invalidatesTags: ["Playground"],
    }),
    getPlaygroundActivity: builder.query<{ calls: PlaygroundCall[] | null; notes: PlaygroundNote[] | null }, void>({
      query: () => "/authsec/playground/activity",
      providesTags: ["PlaygroundActivity"],
    }),
    startPlaygroundRun: builder.mutation<{ run: PlaygroundRun; authorize_url: string }, PlaygroundPersonId>({
      query: (person) => ({ url: "/authsec/playground/runs", method: "POST", body: { person } }),
    }),
    getPlaygroundRun: builder.query<{ run: PlaygroundRun }, string>({
      query: (id) => `/authsec/playground/runs/${id}`,
      providesTags: (_r, _e, id) => [{ type: "PlaygroundRun", id }],
    }),
    runPlaygroundStep: builder.mutation<{ run: PlaygroundRun }, { id: string; step: "id-jag" | "token" | "revoke" }>({
      query: ({ id, step }) => ({ url: `/authsec/playground/runs/${id}/${step}`, method: "POST" }),
      invalidatesTags: (_r, _e, { id }) => [{ type: "PlaygroundRun", id }, "PlaygroundActivity"],
    }),
    callPlaygroundTool: builder.mutation<{ call: ToolCallResult }, { id: string; tool: string; arguments: Record<string, unknown> }>({
      query: ({ id, tool, arguments: args }) => ({ url: `/authsec/playground/runs/${id}/call`, method: "POST", body: { tool, arguments: args } }),
      invalidatesTags: ["PlaygroundActivity"],
    }),
  }),
});

export const {
  useGetPlaygroundQuery,
  useResetPlaygroundMutation,
  useSetPlaygroundRoleMutation,
  useSetPlaygroundToolScopeMutation,
  useSetPlaygroundAgentAccessMutation,
  useApprovePlaygroundAgentMutation,
  useRemovePlaygroundAgentMutation,
  useGetPlaygroundActivityQuery,
  useStartPlaygroundRunMutation,
  useGetPlaygroundRunQuery,
  useRunPlaygroundStepMutation,
  useCallPlaygroundToolMutation,
} = playgroundApi;

/** The run's next step to do, or null when it has revoked. A failed step is the next step again. */
export function nextRunStep(run: PlaygroundRun | undefined): RunStepName | null {
  if (!run) return "sign_in";
  return RUN_STEPS.find((s) => run.steps[s]?.status !== "done") ?? null;
}

/** A readable message from an RTK Query error in AuthSec's {error, error_description} shape. */
export function playgroundErrorMessage(err: unknown): string {
  const e = err as { status?: number | string; data?: { error?: string; error_description?: string; message?: string } } | undefined;
  return e?.data?.error_description || e?.data?.message || e?.data?.error || (e?.status ? `Request failed (${e.status})` : "Request failed");
}

/** True when the error means the Playground is switched off on this server (or not visible to this admin). */
export function isPlaygroundUnavailable(err: unknown): boolean {
  const status = (err as { status?: number | string } | undefined)?.status;
  return status === 404 || status === 403;
}
