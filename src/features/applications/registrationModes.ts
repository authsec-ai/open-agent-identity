/** How apps can get a client ID for an application, in plain words. */

export const DEFAULT_REGISTRATION_MODES = ["dcr", "cimd"];

export const REGISTRATION_MODES = [
  {
    mode: "dcr",
    label: "Apps register themselves",
    caption: "Dynamic Client Registration (DCR)",
    description: "Claude Code, Cursor and most MCP apps register on their own the first time they connect.",
  },
  {
    mode: "cimd",
    label: "Apps bring their own ID",
    caption: "Client-Initiated Metadata Discovery (CIMD)",
    description: "The app publishes a small file at a public URL, and that URL becomes its ID on every install.",
  },
  {
    mode: "prereg",
    label: "You create each client",
    caption: "Pre-registration",
    description: "You add a client here and give its client ID to the app. Best when you know exactly which apps connect.",
  },
] as const;
