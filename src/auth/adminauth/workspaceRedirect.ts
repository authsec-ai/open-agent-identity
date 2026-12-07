const parentDomain = (host: string) => host.split(".").slice(1).join(".");

/**
 * Whether the admin login should send the browser to the workspace's own
 * domain after precheck or signup.
 *
 * Only when this same UI serves that domain: the workspace is a sub-domain of
 * the current host (app.authsec.ai → acme.app.authsec.ai) or a sibling of it
 * (acme.app.authsec.ai → globex.app.authsec.ai). Anywhere else, such as this UI
 * on oai.authsec.ai while workspaces live under app.authsec.ai, a redirect would
 * leave this app for a different one, so the person signs in where they are;
 * login sends workspace_domain explicitly, so that works. Local dev hosts never
 * redirect: they can't serve workspace sub-domains.
 */
export function shouldRedirectToWorkspace(currentHost: string, workspaceDomain: string | null | undefined): boolean {
  const host = currentHost.toLowerCase().trim();
  const target = (workspaceDomain ?? "").toLowerCase().trim();
  if (!target || host === target) return false;
  if (host.includes("localhost") || host.includes("127.0.0.1")) return false;
  if (target.endsWith(`.${host}`)) return true;
  const parent = parentDomain(host);
  // A bare registrable domain ("authsec.ai") isn't a workspace parent: oai.authsec.ai
  // and app.authsec.ai are different apps, not sibling workspaces.
  return parent.split(".").length >= 3 && parent === parentDomain(target);
}
