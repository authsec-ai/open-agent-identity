import { describe, expect, it } from "vitest";

import type { ResourceServer } from "@/app/api/resourceServersApi";

import { buildIntegrationPrompt } from "./resource-server-utils";

const server = {
  id: "app-1",
  name: "Weather MCP",
  resource_uri: "https://mcp.example.com/mcp",
  public_base_url: "https://mcp.example.com",
  protected_base_path: "/mcp",
  scopes_supported: ["weather:tools:read", "weather:tools:write"],
  registration_modes: ["dcr"],
} as unknown as ResourceServer;

describe("buildIntegrationPrompt", () => {
  it("links each SDK's own guide and nothing from the other SDKs", () => {
    const python = buildIntegrationPrompt("python", server);
    expect(python).toContain("https://docs.authsec.dev/sdk/python/protect-mcp-server");
    expect(python).toContain("https://docs.authsec.dev/getting-started");
    expect(python).not.toMatch(/sdk\/go|sdk\/typescript|go get|npm install/);

    const go = buildIntegrationPrompt("go", server);
    expect(go).toContain("https://docs.authsec.dev/sdk/go/protect-mcp-server");
    expect(go).not.toMatch(/sdk\/python|pip install|npm install/);

    const ts = buildIntegrationPrompt("typescript", server);
    expect(ts).toContain("https://docs.authsec.dev/sdk/typescript");
    expect(ts).not.toMatch(/sdk\/python|pip install|go get/);
  });

  it("gives each SDK the steps its docs call out", () => {
    expect(buildIntegrationPrompt("python", server)).toMatch(/tool_inventory_provider[\s\S]*mount_mcp|mount_mcp[\s\S]*tool_inventory_provider/);
    expect(buildIntegrationPrompt("go", server)).toContain("BuildResourceMetadataPath");
    expect(buildIntegrationPrompt("typescript", server)).toContain("principal.subject");
  });

  it("uses this application's values, the docs example in a fenced block, and no secret", () => {
    const prompt = buildIntegrationPrompt("go", server);
    expect(prompt).toContain("Resource URI: https://mcp.example.com/mcp");
    expect(prompt).toContain("https://mcp.example.com/.well-known/oauth-protected-resource/mcp");
    expect(prompt).toContain("weather:tools:read, weather:tools:write");
    expect(prompt).toMatch(/```go\n[\s\S]*authsec\.MountMCP[\s\S]*\n```/);
    expect(prompt).not.toContain("sec_");
  });
});
