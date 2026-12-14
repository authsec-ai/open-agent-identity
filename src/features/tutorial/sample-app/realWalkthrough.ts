import { APP_TAB_PAGE, css, walkSnapshot, withText, type Walkthrough } from "../walkthroughs/model";
import {
  approved,
  assignSamEditor,
  consentRevoked,
  getRealTour,
  loadTourContext,
  resetRealTour,
  revokeSamConsent,
  samRole,
  signedIn,
  waitingForApproval,
  watchServer,
} from "./realTour";

export const REAL_WALKTHROUGH_ID = "sample-app-live";

/** The sample server's own pages: its id is known once the Playground answers. */
const page = (tab: string) => () => {
  const id = getRealTour().server?.id;
  return id ? `/applications/${id}/${tab}` : undefined;
};
/** The element to highlight, or the whole tab page when this screen has none (an empty list, no table). */
const orPage = (find: () => Element | null) => () => find() ?? APP_TAB_PAGE();
const TABLE = orPage(css("[data-main-content-area] table"));
const wholePage = (heading: RegExp) => () => {
  const h2 = withText("[data-main-content-area] h2", heading)();
  return h2?.closest("header")?.parentElement ?? h2;
};
const section = (name: string) => css(`[data-tour="${name}"]`);


/** On Access: Sam's row once assigned, otherwise the Add user button and its toolbar. */
const samRowOrAddUser = () => {
  const email = getRealTour().sam?.email;
  const row = email
    ? Array.from(document.querySelectorAll("[data-main-content-area] tr")).find((r) => (r.textContent ?? "").includes(email))
    : undefined;
  if (row) return row;
  const add = Array.from(document.querySelectorAll("[data-main-content-area] button")).find((b) => /Add user/.test(b.textContent ?? ""));
  return add ?? APP_TAB_PAGE();
};

/**
 * On Connections: the agent's pending row under Access requests (AuthSec
 * files it when the agent asks for a token), or that table while it's empty.
 */
const pendingRequest = () => {
  const h2 = withText("[data-main-content-area] h2", /^Access requests$/)();
  const table = h2?.parentElement?.parentElement?.nextElementSibling ?? null;
  const rows = table ? Array.from(table.querySelectorAll("tr")).filter((r) => /pending/i.test(r.textContent ?? "")) : [];
  return rows.find((r) => /playground/i.test(r.textContent ?? "")) ?? rows[0] ?? table ?? APP_TAB_PAGE();
};

/** On Consent Grants: the row of Sam's grant (it lists the agent's scopes), or the tab while it's empty. */
const grantRow = () => {
  const g = getRealTour().grant;
  const rows = Array.from(document.querySelectorAll("[data-main-content-area] tbody tr"));
  const row = g ? rows.find((r) => g.granted_scopes.every((sc) => (r.textContent ?? "").includes(sc))) : undefined;
  return row ?? rows[0] ?? APP_TAB_PAGE();
};
/** The ⋯ menu on that row, where Revoke consent is. */
const grantActions = () => {
  const row = grantRow();
  const buttons = row.matches("tr") ? row.querySelectorAll("button") : [];
  return buttons.length ? buttons[buttons.length - 1] : row;
};

/** On the Consent Grants steps: says when there's no grant yet. */
const grantNote = () => {
  const s = getRealTour();
  const base = runNote();
  if (base) return base;
  if (s.grant) return null;
  if (!approved(s)) return { text: "No consent here yet: AuthSec records it when the agent gets its token, after your approval (step 2).", tone: "error" as const };
  return { text: "Looking for Sam's consent…", tone: "info" as const };
};

/** The live run's state, on the tour card: what it's doing, or why it stopped. */
const runNote = () => {
  const s = getRealTour();
  if (s.error) return { text: `The run stopped: ${s.error}`, tone: "error" as const };
  if (s.busy) return { text: `${s.busy}…`, tone: "info" as const };
  return null;
};

/** On the approval step: also says when there's nothing to approve yet. */
const approvalNote = () => {
  const s = getRealTour();
  const base = runNote();
  if (base) return base;
  if (approved(s)) return null;
  if (!signedIn(s)) return { text: "Sam hasn't signed in yet: go back to step 1 on the Test tab.", tone: "error" as const };
  if (waitingForApproval(s)) return { text: "AuthSec filed the request. Waiting for your approval.", tone: "info" as const };
  return { text: "The agent hasn't asked this server for a token, so there's no request yet. Open the Test tab to see why.", tone: "error" as const };
};

export const REAL_WALKTHROUGH: Walkthrough = {
  id: REAL_WALKTHROUGH_ID,
  real: true,
  title: "Tour the test app",
  summary: "A real MCP server in AuthSec: its screens, then a live sign-in and consent, approval, tool calls and revoking the consent.",
  level: "Beginner",
  minutes: 8,
  prepare: () => {
    resetRealTour();
    void loadTourContext().catch(() => undefined);
    // Roles are given on the Access tab: keep the server fresh while the tour runs.
    watchServer(() => walkSnapshot().activeId === REAL_WALKTHROUGH_ID && !walkSnapshot().finished);
  },
  steps: [
    {
      id: "setup",
      title: "This is a real MCP server",
      body: "AuthSec sits in front of it, so every request must carry an AuthSec token. Setup is where a server gets connected.",
      route: page("setup"),
      target: orPage(wholePage(/^Connect your server$/)),
    },
    {
      id: "tools",
      title: "Tools: what agents can do",
      body: "Each tool needs a scope. A tool without one is blocked for everyone.",
      route: page("tools"),
      target: TABLE,
    },
    {
      id: "scopes",
      title: "Scopes: the permissions",
      body: "Named permissions, each with a risk level.",
      route: page("scopes"),
      target: TABLE,
    },
    {
      id: "roles",
      title: "Roles: bundles of scopes",
      body: "People get roles, not single scopes. A role decides which tools work for them.",
      route: page("roles"),
      target: TABLE,
    },
    {
      id: "access",
      title: "Access: give Sam a role",
      body: "Sam is the test user. Any agent acting for Sam gets at most what Sam's role allows, so the role you pick here decides which tools will work.",
      route: page("access-assignments"),
      target: samRowOrAddUser,
      task: {
        hint: "Click Add user, choose Sam (the test user), pick a role such as Editor, and save.",
        done: () => samRole(getRealTour()) !== null,
        doItForMe: () => void assignSamEditor(),
        outcome: "Sam has a role on this server. Watch for it again in step 4: the agent's token carries exactly its scopes.",
      },
    },
    {
      id: "clients",
      title: "Clients: the agents",
      body: "Agents and apps registered with this server. An agent has no access of its own: it acts for a person.",
      route: page("clients"),
      target: APP_TAB_PAGE,
    },
    {
      id: "sign-in",
      title: "1. Sam signs in through the agent",
      body: "AuthSec's real sign-in page opens in a pop-up. Sam signs in, then allows the agent on the consent screen.",
      route: page("test"),
      target: section("live-signin"),
      note: runNote,
      task: {
        hint: "Click Sign in as Sam, sign in, then press Allow on the consent screen.",
        done: () => signedIn(getRealTour()) && !getRealTour().busy,
        outcome: "Sam is signed in. The agent got an ID token, never Sam's password, and asked this server for access.",
      },
    },
    {
      id: "consent",
      title: "Sam's consent",
      body: "What Sam allowed on the consent screen, and for how long. It belongs to Sam and the agent's app; when it runs out, the agent must ask Sam again.",
      route: page("test"),
      target: section("live-consent"),
    },
    {
      id: "approve",
      title: "2. Approve the agent",
      body: "The agent is new to this server, so AuthSec held its token and filed an access request for Sam. Approving it also sets the role Sam's agent works under.",
      route: page("connections"),
      target: pendingRequest,
      note: approvalNote,
      task: {
        hint: "Under Access requests, open ⋯ on the pending request, choose Approve with role, pick a role, then Approve. The run carries on by itself.",
        done: () => approved(getRealTour()),
        outcome: "Approved. AuthSec issued the agent's token straight away. No new sign-in needed.",
      },
    },
    {
      id: "grant",
      title: "3. Sam's consent, on record",
      body: "With the token, AuthSec recorded Sam's consent on this server: which agent, which scopes, and until when. Every agent acting for a person shows up here.",
      route: page("consent-grants"),
      target: grantRow,
      note: grantNote,
    },
    {
      id: "tools-live",
      title: "4. See what the agent may do",
      body: "The token carries only the scopes from Sam's role. Each tool call is checked against them.",
      route: page("test"),
      target: section("live-tools"),
      note: runNote,
      task: {
        hint: "Click a tool to call it. Try one that writes and one that deletes.",
        done: () => getRealTour().calls.length > 0,
        outcome: "Allowed calls go through; anything outside Sam's role is refused by the server.",
      },
    },
    {
      id: "revoke",
      title: "5. Revoke Sam's consent",
      body: "Cut the agent off at once. AuthSec cancels its token, and it can't get a new one until Sam signs in and consents again.",
      route: page("consent-grants"),
      target: grantActions,
      note: grantNote,
      task: {
        hint: "Open ⋯ on Sam's grant, choose Revoke consent, and confirm. The agent then tries the server again.",
        done: () => consentRevoked(getRealTour()) && getRealTour().triedAfterRevoke && !getRealTour().busy,
        doItForMe: () => void revokeSamConsent(),
        outcome: "Consent revoked. The agent's next call was refused (see the Test tab).",
      },
    },
  ],
  value: "Every agent call is tied to a person, a consent, an approval, a role and a scope. AuthSec checks them all on each call, and revoking the consent cuts the agent off at once.",
};
