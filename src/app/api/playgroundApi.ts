import { baseApi } from "./baseApi";

/**
 * Playground — a sandbox every workspace gets on first sign-in: a hosted
 * Notes MCP server, a "Notes Assistant" app, two test people (Sam, Alex) and
 * a built-in agent that walks the ID-JAG flow for real. It is hidden from
 * Applications, Users, counts and logs. Every route 404s while the backend
 * has PLAYGROUND_ENABLED off.
 */

export type PlaygroundPersonKey = "sam" | "alex";
export type PlaygroundRole = "viewer" | "editor" | "admin" | "none";

export interface PlaygroundPerson {
  person: PlaygroundPersonKey;
  name: string;
  email: string;
  password: string;
  role: PlaygroundRole;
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
  /** Scopes the tool needs right now (empty: nobody can call it). */
  scopes: string[] | null;
}

export interface PlaygroundConnectedAgent {
  client_id: string;
  name: string;
  status: "pending_approval" | "approved" | "revoked" | string;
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
  roles: { name: Exclude<PlaygroundRole, "none">; scopes: string[] }[];
  tools: PlaygroundTool[];
  connected_agents: PlaygroundConnectedAgent[];
  notes: PlaygroundNote[];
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

export type RunStepKey = "sign_in" | "id_jag" | "token" | "revoke";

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
  person: PlaygroundPersonKey;
  steps: Partial<Record<RunStepKey, RunStep>>;
  has_token: boolean;
  expires_at: string;
  created_at: string;
}

export interface PlaygroundToolCall {
  tool: string;
  request: unknown;
  http_status: number;
  www_authenticate?: string;
  response?: unknown;
  called_at: string;
  token_sent: boolean;
  token_scope?: string;
  /** The Notes server's explanation of a refusal (also in Activity). */
  reason?: string;
}

const playgroundApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getPlayground: builder.query<PlaygroundState, void>({
      query: () => ({ url: "/authsec/playground" }),
      providesTags: ["Playground"],
    }),
    resetPlayground: builder.mutation<PlaygroundState, void>({
      query: () => ({ url: "/authsec/playground/reset", method: "POST" }),
      invalidatesTags: ["Playground", "PlaygroundRun"],
    }),
    setPlaygroundRole: builder.mutation<unknown, { person: PlaygroundPersonKey; role: PlaygroundRole }>({
      query: ({ person, role }) => ({ url: `/authsec/playground/people/${person}/role`, method: "PUT", body: { role } }),
      invalidatesTags: ["Playground"],
    }),
    setPlaygroundToolScope: builder.mutation<unknown, { tool: string; scope: string }>({
      query: ({ tool, scope }) => ({ url: `/authsec/playground/tools/${tool}/scope`, method: "PUT", body: { scope } }),
      invalidatesTags: ["Playground"],
    }),
    setPlaygroundAgentAccess: builder.mutation<unknown, boolean>({
      query: (allowed) => ({ url: "/authsec/playground/agent-access", method: "PUT", body: { allowed } }),
      invalidatesTags: ["Playground"],
    }),
    approvePlaygroundAgent: builder.mutation<unknown, string>({
      query: (clientId) => ({ url: `/authsec/playground/agents/${encodeURIComponent(clientId)}/approve`, method: "POST" }),
      invalidatesTags: ["Playground"],
    }),
    removePlaygroundAgent: builder.mutation<unknown, string>({
      query: (clientId) => ({ url: `/authsec/playground/agents/${encodeURIComponent(clientId)}`, method: "DELETE" }),
      invalidatesTags: ["Playground"],
    }),
    getPlaygroundActivity: builder.query<{ calls: PlaygroundCall[]; notes: PlaygroundNote[] }, void>({
      query: () => ({ url: "/authsec/playground/activity" }),
      providesTags: ["Playground"],
    }),
    startPlaygroundRun: builder.mutation<{ run: PlaygroundRun; authorize_url: string }, PlaygroundPersonKey>({
      query: (person) => ({ url: "/authsec/playground/runs", method: "POST", body: { person } }),
    }),
    getPlaygroundRun: builder.query<{ run: PlaygroundRun }, string>({
      query: (id) => ({ url: `/authsec/playground/runs/${id}` }),
      providesTags: (_r, _e, id) => [{ type: "PlaygroundRun", id }],
    }),
    playgroundRunStep: builder.mutation<{ run: PlaygroundRun }, { id: string; step: "id-jag" | "token" | "revoke" }>({
      query: ({ id, step }) => ({ url: `/authsec/playground/runs/${id}/${step}`, method: "POST" }),
      invalidatesTags: (_r, _e, { id }) => [{ type: "PlaygroundRun", id }, "Playground"],
    }),
    callPlaygroundTool: builder.mutation<
      { call: PlaygroundToolCall },
      { id: string; tool: string; arguments?: Record<string, unknown> }
    >({
      query: ({ id, tool, arguments: args }) => ({
        url: `/authsec/playground/runs/${id}/call`,
        method: "POST",
        body: { tool, arguments: args ?? {} },
      }),
      invalidatesTags: ["Playground"],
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
  usePlaygroundRunStepMutation,
  useCallPlaygroundToolMutation,
} = playgroundApi;
