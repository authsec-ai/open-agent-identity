import type { ReadinessState } from "./types";

/** What each tab-bar dot colour means, for the tooltip and screen readers. */
export const DOT_MEANING: Record<ReadinessState, string> = {
  ok: "Done",
  warn: "Needs attention",
  err: "Blocked",
  none: "Not started",
};

/** "Setup · Needs attention · Protection check not run yet" */
export function dotTitle(label: string, state: ReadinessState, detail?: string): string {
  const meaning = DOT_MEANING[state];
  return detail && detail !== meaning ? `${label} · ${meaning} · ${detail}` : `${label} · ${meaning}`;
}
