import type { ResourceServer } from "@/app/api/resourceServersApi";
import type { ShowMeContext } from "@/features/tutorial/show-me/demoRun";

import { buildEnvSnippet, buildSDKContent, computeOAuthIssuerURL } from "../resource-servers/resource-server-utils";

/**
 * "Show me how it's done" on Setup: the simulated run (install, write the server,
 * add the settings, run, deploy) with this application's real name, URL and
 * scopes. The demo plays the Python SDK, the one its terminal lines follow, and
 * never includes the real secret.
 */
export function setupDemoContext(application: ResourceServer): ShowMeContext {
  const serverPy = buildSDKContent("python", application).snippets.find((s) => s.title === "server.py")?.code ?? "";
  return {
    kind: "application",
    name: application.name,
    clientId: "",
    appName: application.name,
    resourceUri: application.resource_uri,
    scopes: application.scopes_supported ?? [],
    issuer: computeOAuthIssuerURL(),
    files: [
      { name: "server.py", language: "python", code: serverPy },
      { name: ".env", language: "dotenv", code: buildEnvSnippet(application, null, "dotenv") },
    ],
  };
}
