import { Fragment, type ReactNode } from "react";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * The words a first-time visitor meets on the Playground, in plain language.
 * Story lines mark them as [[key|shown text]] and the page renders a hover
 * explanation.
 */
const GLOSSARY: Record<string, { term: string; meaning: string }> = {
  agent: {
    term: "Agent",
    meaning: "A program (often AI) that does work for a person, like reading or writing notes. It needs permission, just like the person.",
  },
  "id-token": {
    term: "ID token",
    meaning: "Proof of who signed in, signed by AuthSec. It says \"this is Sam\" but opens no app on its own.",
  },
  "id-jag": {
    term: "ID-JAG",
    meaning:
      "Identity Assertion JWT Authorization Grant. A short-lived pass from the company's identity provider (here AuthSec) that says: this agent may reach this app for this person. It works once.",
  },
  "access-token": {
    term: "Access token",
    meaning: "The key the agent shows the Notes server on every call. It lists the scopes it carries and expires on its own.",
  },
  scope: {
    term: "Scope",
    meaning: "One permission, like notes:read or notes:delete. Each tool needs a scope; a token only carries the ones the person's role allows.",
  },
  role: {
    term: "Role",
    meaning: "What a person may do in an app. Viewer reads, editor reads and writes, admin can also delete.",
  },
  "mcp-server": {
    term: "MCP server",
    meaning: "A server that offers tools to AI agents over the Model Context Protocol. Here it's the Notes server with four tools.",
  },
  "company-rule": {
    term: "Company rule",
    meaning: "The company's say over which agents may reach which apps. AuthSec checks it before issuing an ID-JAG, so one switch can stop an agent everywhere.",
  },
  revoke: {
    term: "Revoke",
    meaning: "Cancel a token before it expires. Every later call with it is refused, and the person doesn't have to change anything.",
  },
  consent: {
    term: "Consent",
    meaning: "The page where a person allows an app to act for them. In the automatic demo AuthSec clicks Allow, just this once.",
  },
};

export function Term({ k, children }: { k: string; children?: ReactNode }) {
  const entry = GLOSSARY[k];
  if (!entry) return <>{children}</>;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="cursor-help underline decoration-dotted decoration-muted-foreground/70 underline-offset-2">
          {children ?? entry.term}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs text-xs leading-relaxed">
        <span className="font-semibold">{entry.term}.</span> {entry.meaning}
      </TooltipContent>
    </Tooltip>
  );
}

/** How a term reads inside a sentence: "Role" → "role", "ID-JAG" stays. */
function inline(term: string): string {
  return /^[A-Z][a-z]/.test(term) ? term[0].toLowerCase() + term.slice(1) : term;
}

/** Renders a line that marks glossary words as [[key|text]] or [[key]]. */
export function RichText({ text }: { text: string }) {
  const parts = text.split(/(\[\[[a-z-]+(?:\|[^\]]+)?\]\])/g);
  return (
    <>
      {parts.map((part, i) => {
        const m = part.match(/^\[\[([a-z-]+)(?:\|([^\]]+))?\]\]$/);
        if (!m) return <Fragment key={i}>{part}</Fragment>;
        return (
          <Term key={i} k={m[1]}>
            {m[2] ?? inline(GLOSSARY[m[1]]?.term ?? m[1])}
          </Term>
        );
      })}
    </>
  );
}
