import type { ReactNode } from "react";
import { ExternalLink } from "lucide-react";

import type { SnippetLanguage } from "../docs";
import type { Snippet } from "../snippets";
import { CodeTabs } from "./CodeTabs";

interface SampleCodeProps {
  /** One or two sentences on what the code does and where its values come from. */
  intro: ReactNode;
  /** The guide this code belongs to. */
  docsHref?: string;
  docsLabel?: string;
  snippets: Snippet[];
  sdkDocs: Partial<Record<SnippetLanguage, string>>;
  initial?: Snippet["id"];
}

/**
 * The one way the console shows sample code: a short intro with its guide,
 * then the language tabs. Used by the wizards' Code step and by the
 * View code panel, so every sample looks and reads the same.
 */
export function SampleCode({ intro, docsHref, docsLabel = "Read the guide", snippets, sdkDocs, initial }: SampleCodeProps) {
  return (
    <div className="space-y-4">
      <p className="text-[13px] leading-5 text-(--color-text-muted)">
        {intro}
        {docsHref ? (
          <>
            {" "}
            <a
              href={docsHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-(--color-primary) hover:underline"
            >
              {docsLabel}
              <ExternalLink className="size-3" />
            </a>
          </>
        ) : null}
      </p>
      <CodeTabs snippets={snippets} sdkDocs={sdkDocs} initial={initial} />
    </div>
  );
}
