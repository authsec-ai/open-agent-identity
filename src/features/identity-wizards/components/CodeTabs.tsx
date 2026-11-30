import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { CodeBlock } from "@/components/ui/code-block";
import { cn } from "@/lib/utils";
import type { SnippetLanguage } from "../docs";
import type { Snippet } from "../snippets";

interface CodeTabsProps {
  snippets: Snippet[];
  /** SDK reference per language, linked under that language's code. */
  sdkDocs: Partial<Record<SnippetLanguage, string>>;
  initial?: Snippet["id"];
}

const SDK_NAMES: Record<SnippetLanguage, string> = { python: "Python SDK", typescript: "TypeScript SDK", go: "Go SDK" };

/** Copy-ready code, one tab per language, each pointing at its own SDK reference. */
export function CodeTabs({ snippets, sdkDocs, initial }: CodeTabsProps) {
  const [active, setActive] = useState<Snippet["id"]>(initial ?? snippets[0]?.id);
  const current = snippets.find((s) => s.id === active) ?? snippets[0];
  const docsHref = current && current.id in SDK_NAMES ? sdkDocs[current.id as SnippetLanguage] : undefined;
  const blocks = current?.blocks ?? (current ? [{ title: current.title, language: current.language, code: current.code }] : []);

  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Code samples" className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-(--color-border-subtle)">
        {snippets.map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={s.id === current?.id}
            onClick={() => setActive(s.id)}
            className={cn(
              "-mb-px shrink-0 border-b-2 px-3 py-2 text-[13px] font-medium transition-colors duration-150",
              s.id === current?.id
                ? "border-(--color-primary) text-(--color-primary)"
                : "border-transparent text-(--color-text-muted) hover:text-(--color-text)",
            )}
          >
            {s.label}
          </button>
        ))}
      </div>
      {current ? (
        <div role="tabpanel" className="space-y-3">
          {current.unsupported ? (
            <p className="rounded-lg border border-(--color-border-subtle) px-4 py-5 text-[13px] text-(--color-text-muted)">{current.unsupported}</p>
          ) : (
            blocks.map((b, i) => <CodeBlock key={`${current.id}-${i}`} code={b.code} language={b.language} title={b.title} />)
          )}
          {docsHref ? (
            <a href={docsHref} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12px] font-medium text-(--color-primary) hover:underline">
              {SDK_NAMES[current.id as SnippetLanguage]} reference
              <ExternalLink className="size-3" />
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
