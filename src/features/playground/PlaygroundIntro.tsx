import { useState } from "react";
import { Bot, FileText, ShieldCheck, User, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RichText } from "./glossary";

/**
 * The Playground's first-visit intro: three short cards (the problem, the
 * idea, the cast), then the first story plays by itself. Skippable, and the
 * page's "How this works" button opens it again.
 */

const CARDS: { title: string; body: string[] }[] = [
  {
    title: "The problem",
    body: [
      "AI [[agent|agents]] now work for people: they read files, write notes, open tickets.",
      "If each app asked each person to approve each agent, the company couldn't see who can do what, or stop an agent quickly.",
    ],
  },
  {
    title: "The idea: ID-JAG",
    body: [
      "With an [[id-jag|ID-JAG]], the agent asks the company's identity provider (here, AuthSec) for a short pass to each app.",
      "AuthSec checks who the person is, the [[company-rule]] and the person's [[role]]. The app then gets a token with only what that role allows.",
    ],
  },
  {
    title: "Try it",
    body: [
      "Chat with the Notes Assistant, a real AI agent, as Sam or Alex. The panel beside the chat shows each step AuthSec takes, and lets you change roles and rules as you go.",
      "Or open the Guided tour and watch a story play out step by step. Everything here is a sandbox, and Reset puts it back.",
    ],
  },
];

function Cast() {
  const items = [
    { icon: <User className="size-4" />, name: "Sam and Alex", what: "two test people (Sam edits, Alex only reads)" },
    { icon: <Bot className="size-4" />, name: "Playground Notes Agent", what: "the agent that works for them" },
    { icon: <ShieldCheck className="size-4" />, name: "AuthSec", what: "signs people in and decides what agents get" },
    { icon: <FileText className="size-4" />, name: "Notes server", what: "an MCP server with four tools, each needing a scope" },
  ];
  return (
    <ul className="mt-3 grid gap-2 sm:grid-cols-2">
      {items.map((i) => (
        <li key={i.name} className="flex items-start gap-2 rounded-md border bg-background p-2 text-sm">
          <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-muted">{i.icon}</span>
          <span>
            <span className="font-medium">{i.name}</span>
            <span className="text-muted-foreground">: {i.what}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function PlaygroundIntro({
  onPlay,
  onChat,
  onClose,
}: {
  onPlay: () => void;
  onChat: () => void;
  onClose: () => void;
}) {
  const [i, setI] = useState(0);
  const card = CARDS[i];
  const last = i === CARDS.length - 1;
  return (
    <section className="relative rounded-lg border border-primary/30 bg-primary/5 p-4 animate-in fade-in duration-300">
      <button
        type="button"
        onClick={onClose}
        className="absolute right-3 top-3 rounded p-1 text-muted-foreground hover:bg-muted"
        aria-label="Skip the intro"
      >
        <X className="size-4" />
      </button>
      <p className="text-xs font-medium uppercase tracking-wide text-primary">
        New here? {i + 1} of {CARDS.length}
      </p>
      <h2 className="mt-1 text-lg font-semibold">{card.title}</h2>
      <div className="mt-1 max-w-3xl space-y-1.5 text-sm">
        {card.body.map((line) => (
          <p key={line}>
            <RichText text={line} />
          </p>
        ))}
      </div>
      {last && <Cast />}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="mr-auto flex gap-1">
          {CARDS.map((c, n) => (
            <button
              key={c.title}
              type="button"
              aria-label={c.title}
              onClick={() => setI(n)}
              className={cn("size-2 rounded-full", n === i ? "bg-primary" : "bg-primary/25")}
            />
          ))}
        </div>
        <Button variant="ghost" size="sm" onClick={onClose}>
          Skip
        </Button>
        {i > 0 && (
          <Button variant="outline" size="sm" onClick={() => setI(i - 1)}>
            Back
          </Button>
        )}
        {last ? (
          <>
            <Button variant="outline" size="sm" onClick={onPlay}>
              Watch a story
            </Button>
            <Button size="sm" onClick={onChat}>
              Start chatting
            </Button>
          </>
        ) : (
          <Button size="sm" onClick={() => setI(i + 1)}>
            Next
          </Button>
        )}
      </div>
    </section>
  );
}
