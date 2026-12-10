/** Whether this workspace has seen the Playground intro (kept in localStorage). */
const introKey = (workspaceId: string) => `authsec.playground.intro.${workspaceId}`;

export function introSeen(workspaceId: string): boolean {
  try {
    return localStorage.getItem(introKey(workspaceId)) === "1";
  } catch {
    return true;
  }
}

export function markIntroSeen(workspaceId: string) {
  try {
    localStorage.setItem(introKey(workspaceId), "1");
  } catch {
    /* private mode: show it again next time */
  }
}
