import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { FlaskConical, X } from "lucide-react";

import { useGetPlaygroundQuery } from "@/app/api/playgroundApi";
import { Button } from "@/components/ui/button";
import { resolveWorkspaceId } from "@/utils/workspace";

const dismissKey = (ws: string | null) => `authsec.playground.welcome.dismissed.${ws ?? "none"}`;

/**
 * First-login welcome on the Dashboard: the workspace's Playground is ready.
 * Shown until dismissed (per workspace), and only when the server has the
 * Playground on.
 */
export function PlaygroundWelcome() {
  const navigate = useNavigate();
  const ws = resolveWorkspaceId();
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(dismissKey(ws)) === "1");
  const { data } = useGetPlaygroundQuery(undefined, { skip: dismissed });
  if (dismissed || !data) return null;

  const close = () => {
    localStorage.setItem(dismissKey(ws), "1");
    setDismissed(true);
  };

  return (
    <div className="mb-4 flex items-start gap-3 rounded-lg border border-primary/30 bg-primary/5 p-4">
      <FlaskConical className="mt-0.5 size-5 shrink-0 text-primary" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium">Your Playground is ready</p>
        <p className="mt-0.5 text-muted-foreground">
          A real Notes MCP server, two test people and an agent, set up for you. Watch an agent get access with ID-JAG,
          change a role and see a call get refused, or connect your own agent. Nothing there touches your real apps.
        </p>
        <Button size="sm" className="mt-2" onClick={() => navigate("/playground")}>
          Open the Playground
        </Button>
      </div>
      <button type="button" aria-label="Dismiss" onClick={close} className="text-muted-foreground hover:text-foreground">
        <X className="size-4" />
      </button>
    </div>
  );
}
