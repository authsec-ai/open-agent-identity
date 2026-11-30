import { getDemoDb, notifyDemoChange } from "../demo/state";
import { refreshDemoQueries } from "../refresh";
import { walk } from "./model";
import { WALKTHROUGHS } from "./scenarios";

/** Starts (or restarts) a walkthrough, first putting the demo data in the state it expects. */
export function startWalkthrough(id: string, dispatch: (action: unknown) => unknown): void {
  const wt = WALKTHROUGHS.find((w) => w.id === id);
  if (wt?.prepare) {
    wt.prepare(getDemoDb());
    notifyDemoChange();
    refreshDemoQueries(dispatch);
  }
  walk.start(id);
}
