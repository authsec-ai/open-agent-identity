/** Setup for connecting an outside agent to the Playground's Notes server. */
export interface ConnectSnippet {
  key: string;
  label: string;
  file: string;
  language: string;
  hint: string;
  code: string;
}

export function connectSnippets(url: string): ConnectSnippet[] {
  return [
    {
      key: "claude",
      label: "Claude Desktop",
      file: "claude_desktop_config.json",
      language: "json",
      hint: "Settings → Connectors → Add custom connector, and paste the server URL. Or add it to the config file:",
      code: JSON.stringify({ mcpServers: { "authsec-notes": { command: "npx", args: ["-y", "mcp-remote", url] } } }, null, 2),
    },
    {
      key: "cursor",
      label: "Cursor",
      file: ".cursor/mcp.json",
      language: "json",
      hint: "Add the server, then open Cursor's MCP settings and sign in when it asks.",
      code: JSON.stringify({ mcpServers: { "authsec-notes": { url } } }, null, 2),
    },
    {
      key: "vscode",
      label: "VS Code",
      file: ".vscode/mcp.json",
      language: "json",
      hint: "Add the server, then start it from the MCP view and sign in when it asks.",
      code: JSON.stringify({ servers: { "authsec-notes": { type: "http", url } } }, null, 2),
    },
  ];
}
