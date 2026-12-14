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

/** One message of the AI agent's conversation (OpenAI chat format). */
export interface AIToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}
export interface AIMessage {
  role: "user" | "assistant" | "tool";
  content: string;
  tool_calls?: AIToolCall[];
  tool_call_id?: string;
}

export interface PlaygroundState {
  /** The AI agent: enabled when the server has a model key. */
  ai?: { enabled: boolean; model?: string };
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
  /** "automatic" when AuthSec played the person's part of the sign-in. */
  how?: string;
  /** register: the agent's registration with the server. */
  approval?: string;
  /** token: the access request AuthSec filed when the agent wasn't approved. */
  access_request_id?: string;
  /** discover: the tools the server listed. */
  tools?: string[];
  /** sign_in: what the person allowed on AuthSec's consent screen. */
  consent?: {
    /** now: decided on this sign-in; earlier: an earlier decision still runs; once: this sign-in only. */
    choice: "now" | "earlier" | "once";
    scopes?: string[];
    until?: string;
    time_limited?: boolean;
  };
}

export type ServerStepKey = "register" | "id_jag" | "token" | "discover" | "revoke" | "forget";

/** A tool an MCP server listed. `fn` is the name the AI model knows it by. */
export interface RunTool {
  fn: string;
  name: string;
  title?: string;
  description?: string;
}

/** A run's progress with one MCP server. */
export interface RunServer {
  name: string;
  steps: Partial<Record<ServerStepKey, RunStep>>;
  has_token: boolean;
  tools: RunTool[];
}

/** An MCP server the agent can use: Notes, or one from Applications. */
export interface PlaygroundServer {
  id: string;
  name: string;
  built_in: boolean;
  /** The Playground's sample MCP server: a real app, in Applications. */
  sample: boolean;
  mcp_url: string;
  resource_uri: string;
  scopes: string[];
  roles: { id: string; name: string; scopes: string[] }[];
  /** Role id per person, or "none". */
  people: Record<PlaygroundPersonKey, string>;
  agent_allowed: boolean;
  approval: "approved" | "pending_approval" | "revoked" | "none";
  ready: boolean;
}

export interface PlaygroundRun {
  id: string;
  person: PlaygroundPersonKey;
  steps: Partial<Record<RunStepKey, RunStep>>;
  has_token: boolean;
  expires_at: string;
  created_at: string;
  /** Progress with each MCP server, by server id. */
  servers?: Record<string, RunServer>;
}

export interface PlaygroundToolCall {
  tool: string;
  /** Which MCP server answered. */
  server?: string;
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
    /**
     * Opens a run. With auto, AuthSec signs the test person in itself (the
     * real login and consent pages, no typing) and the run comes back signed
     * in; otherwise open authorize_url for the person to sign in.
     */
    startPlaygroundRun: builder.mutation<
      { run: PlaygroundRun; authorize_url: string },
      /** askConsent: forget the person's earlier consent first, so AuthSec shows the consent screen again. */
      { person: PlaygroundPersonKey; auto?: boolean; askConsent?: boolean }
    >({
      query: ({ person, auto, askConsent }) => ({
        url: "/authsec/playground/runs",
        method: "POST",
        body: { person, auto: !!auto, ...(askConsent ? { ask_consent: true } : {}) },
      }),
      invalidatesTags: ["Playground"],
    }),
    getPlaygroundRun: builder.query<{ run: PlaygroundRun }, string>({
      query: (id) => ({ url: `/authsec/playground/runs/${id}` }),
      providesTags: (_r, _e, id) => [{ type: "PlaygroundRun", id }],
    }),
    playgroundRunStep: builder.mutation<{ run: PlaygroundRun }, { id: string; step: "id-jag" | "token" | "revoke" }>({
      query: ({ id, step }) => ({ url: `/authsec/playground/runs/${id}/${step}`, method: "POST" }),
      invalidatesTags: (_r, _e, { id }) => [{ type: "PlaygroundRun", id }, "Playground"],
    }),
    getPlaygroundServers: builder.query<{ servers: PlaygroundServer[] }, void>({
      query: () => ({ url: "/authsec/playground/servers" }),
      providesTags: ["Playground"],
    }),
    setPlaygroundServerRole: builder.mutation<unknown, { server: string; person: PlaygroundPersonKey; roleId: string }>({
      query: ({ server, person, roleId }) => ({
        url: `/authsec/playground/servers/${server}/people/${person}/role`,
        method: "PUT",
        body: { role_id: roleId },
      }),
      invalidatesTags: ["Playground"],
    }),
    setPlaygroundServerAgentAccess: builder.mutation<unknown, { server: string; allowed: boolean }>({
      query: ({ server, allowed }) => ({ url: `/authsec/playground/servers/${server}/agent-access`, method: "PUT", body: { allowed } }),
      invalidatesTags: ["Playground"],
    }),
    playgroundServerStep: builder.mutation<{ run: PlaygroundRun }, { id: string; server: string; step: ServerStepKey }>({
      query: ({ id, server, step }) => ({ url: `/authsec/playground/runs/${id}/servers/${server}/steps/${step}`, method: "POST" }),
      invalidatesTags: (_r, _e, { id }) => [{ type: "PlaygroundRun", id }, "Playground"],
    }),
    callPlaygroundServerTool: builder.mutation<
      { call: PlaygroundToolCall },
      { id: string; server: string; tool: string; arguments?: Record<string, unknown> }
    >({
      query: ({ id, server, tool, arguments: args }) => ({
        url: `/authsec/playground/runs/${id}/servers/${server}/call`,
        method: "POST",
        body: { tool, arguments: args ?? {} },
      }),
      invalidatesTags: ["Playground"],
    }),
    /** The AI agent's next message. The model key stays on the server. */
    playgroundThink: builder.mutation<{ message: AIMessage; model: string }, { id: string; messages: AIMessage[] }>({
      query: ({ id, messages }) => ({ url: `/authsec/playground/runs/${id}/think`, method: "POST", body: { messages } }),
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

/** For code outside components (the test app's live run) that dispatches these directly. */
export const playgroundEndpoints = playgroundApi.endpoints;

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
  useLazyGetPlaygroundRunQuery,
  usePlaygroundRunStepMutation,
  useCallPlaygroundToolMutation,
  usePlaygroundThinkMutation,
  useGetPlaygroundServersQuery,
  useSetPlaygroundServerRoleMutation,
  useSetPlaygroundServerAgentAccessMutation,
  usePlaygroundServerStepMutation,
  useCallPlaygroundServerToolMutation,
} = playgroundApi;
