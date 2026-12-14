import { blockTitled, css, withText, type Walkthrough } from "../walkthroughs/model";
import { provisionSampleApp } from "./provision";
import { SAMPLE_AGENT, SAMPLE_APP, SAMPLE_APP_ID, SAMPLE_USER, SAMPLE_WALKTHROUGH_ID } from "./sampleData";
import { isSampleRunComplete, sampleRun } from "./sampleRun";
import { cancelLiveRun, liveAvailable, liveContext, runLiveAll } from "./liveRun";

const page = (tab: string) => `/applications/${SAMPLE_APP_ID}/${tab}`;
const TABLE = css("[data-main-content-area] table");
/** A whole tab page rather than one card: the page root is the element wrapping the page's <header> with this h2. */
const wholePage = (heading: RegExp) => () => {
  const h2 = withText("[data-main-content-area] h2", heading)();
  return h2?.closest("header")?.parentElement ?? h2;
};
const SETUP_PAGE = wholePage(/^Connect your server$/);
const ACCESS_PAGE = wholePage(/^Assign access$/);

export const SAMPLE_WALKTHROUGH: Walkthrough = {
  id: SAMPLE_WALKTHROUGH_ID,
  title: "Tour the test app",
  summary: `Provisions ${SAMPLE_APP.name}, walks every screen of an application, then runs a live sign-in, ID-JAG, tool call and revoke.`,
  level: "Beginner",
  minutes: 8,
  prepare: (db) => {
    cancelLiveRun();
    provisionSampleApp(db);
  },
  steps: [
    {
      id: "setup",
      title: "Setup: put AuthSec in front of the server",
      body: `${SAMPLE_APP.name} is a small MCP server AuthSec just provisioned for you. Setup is where a real server gets the SDK and its settings, so every request has to carry an AuthSec token.`,
      route: page("setup"),
      target: SETUP_PAGE,
    },
    {
      id: "tools",
      title: "Tools: what agents can do",
      body: "These are the four actions the server offers to agents. Each one is mapped to a scope. An unmapped tool is blocked for everyone until an admin maps it.",
      route: page("tools"),
      target: TABLE,
    },
    {
      id: "scopes",
      title: "Scopes: the permissions",
      body: "A scope is a named permission with a risk level. Here notes:read is low risk, notes:write medium and notes:delete high.",
      route: page("scopes"),
      target: TABLE,
    },
    {
      id: "roles",
      title: "Roles: bundles of scopes",
      body: "Roles group scopes so you don't grant them one by one. Viewer is the default for new users, Editor adds writing, and Owner can also delete.",
      route: page("roles"),
      target: TABLE,
    },
    {
      id: "access",
      title: "Access: who holds which role",
      body: `${SAMPLE_USER.name} (${SAMPLE_USER.email}) was given the Editor role, so anything acting for Sam can read and write notes, but not delete them.`,
      route: page("access-assignments"),
      target: ACCESS_PAGE,
    },
    {
      id: "clients",
      title: "Clients: the agents and apps",
      body: `${SAMPLE_AGENT.name} is the AI agent that will work on Sam's behalf. It's registered and approved, but it has no access of its own. It only gets what a user consents to.`,
      route: page("clients"),
      target: withText("[data-main-content-area] tr", /Sample Notes Agent/),
    },
    {
      id: "connections",
      title: "Connections: who is plugged in",
      body: "Every client connected to this server is listed here, along with any access requests waiting for an admin. You can revoke a connection to cut an agent off.",
      route: page("connections"),
      target: blockTitled(/^Active connections$/),
    },
    {
      id: "consent-empty",
      title: "Consent grants: what users allowed",
      body: "When a user lets an agent act for them, AuthSec records that as a consent grant. The list is empty for now. The live run on the next screen creates the first grant.",
      route: page("consent-grants"),
      target: blockTitled(/^Consent grants$/),
    },
    {
      id: "test",
      title: "Test: the whole path, live",
      body: "This part is live: AuthSec's real sign-in and consent screen, a signed ID-JAG, a real MCP tool call and a revoke. The agent signs Sam in, Sam consents, AuthSec issues an ID-JAG for the server, the agent calls a tool, and then its token is revoked.",
      route: page("test"),
      target: css('[data-tour="sample-run"]'),
      task: {
        hint: "Click Run on the first step to sign in as Sam in a pop-up, then run the rest. Run all does it without the pop-up.",
        done: isSampleRunComplete,
        doItForMe: (db, dispatch) => {
          if (db.sampleRun?.mode === "simulated" || !liveAvailable()) {
            sampleRun.runAll(db);
            return;
          }
          void runLiveAll(liveContext(db, dispatch));
        },
        outcome:
          "create_note succeeded and delete_note was refused, because Editor has no notes:delete. After the revoke, the same agent got a 401 on its very next call.",
      },
    },
    {
      id: "consent-after",
      title: "The grant is on record",
      body: "Sam's consent is now listed, with the scopes it covers and when it expires. Revoking it here stops the agent getting new tokens for Sam.",
      route: page("consent-grants"),
      target: withText("[data-main-content-area] tr", /Sample Notes Agent/),
    },
  ],
  value:
    "Every agent action is tied to a person, a consent, a role and a scope. AuthSec checks all of them on each call, records each decision, and can cut access off instantly.",
};
