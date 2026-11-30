import { useState } from "react";
import { Check, Copy, FileCode2, SquareTerminal } from "lucide-react";
import { useTheme } from "next-themes";
import { PrismLight as SyntaxHighlighter } from "react-syntax-highlighter";
import bash from "react-syntax-highlighter/dist/esm/languages/prism/bash";
import go from "react-syntax-highlighter/dist/esm/languages/prism/go";
import ini from "react-syntax-highlighter/dist/esm/languages/prism/ini";
import python from "react-syntax-highlighter/dist/esm/languages/prism/python";
import typescript from "react-syntax-highlighter/dist/esm/languages/prism/typescript";
import yaml from "react-syntax-highlighter/dist/esm/languages/prism/yaml";
import oneLight from "react-syntax-highlighter/dist/esm/styles/prism/one-light";
import vscDarkPlus from "react-syntax-highlighter/dist/esm/styles/prism/vsc-dark-plus";

import { cn } from "@/lib/utils";

SyntaxHighlighter.registerLanguage("bash", bash);
SyntaxHighlighter.registerLanguage("go", go);
SyntaxHighlighter.registerLanguage("ini", ini);
SyntaxHighlighter.registerLanguage("python", python);
SyntaxHighlighter.registerLanguage("typescript", typescript);
SyntaxHighlighter.registerLanguage("yaml", yaml);

/** Display names and highlighter grammars for the languages the console shows. */
const LANGUAGES: Record<string, { label: string; grammar: string }> = {
  bash: { label: "Shell", grammar: "bash" },
  shell: { label: "Shell", grammar: "bash" },
  go: { label: "Go", grammar: "go" },
  python: { label: "Python", grammar: "python" },
  typescript: { label: "TypeScript", grammar: "typescript" },
  yaml: { label: "YAML", grammar: "yaml" },
  dotenv: { label: ".env", grammar: "ini" },
  env: { label: ".env", grammar: "ini" },
};

const SHELL = new Set(["bash", "shell"]);

export interface CodeBlockProps {
  code: string;
  /** bash, go, python, typescript, yaml or dotenv. */
  language: string;
  /** A file name ("server.go") or a short caption. Shell blocks default to "Terminal". */
  title?: string;
  /** Defaults to on for files longer than a few lines, off for shell commands. */
  lineNumbers?: boolean;
  /** Scroll the body past this height (px). */
  maxHeight?: number;
  className?: string;
}

/**
 * A code sample the way vendor docs show one: a header with the file name and
 * language, a copy button, and syntax highlighting that follows the theme.
 */
export function CodeBlock({ code, language, title, lineNumbers, maxHeight = 420, className }: CodeBlockProps) {
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  const [copied, setCopied] = useState(false);

  const lang = LANGUAGES[language] ?? { label: language, grammar: "text" };
  const shell = SHELL.has(language);
  const lines = code.split("\n").length;
  const numbered = lineNumbers ?? (!shell && lines > 4);
  const caption = title ?? (shell ? "Terminal" : undefined);
  const Icon = shell ? SquareTerminal : FileCode2;

  const copy = () => {
    navigator.clipboard
      ?.writeText(code)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => {});
  };

  return (
    <figure
      className={cn(
        "m-0 overflow-hidden rounded-lg border",
        dark ? "border-[#2b2f36] bg-[#1e1e1e]" : "border-(--color-border-subtle) bg-[#fafbfc]",
        className,
      )}
    >
      <figcaption
        className={cn(
          "flex h-9 items-center justify-between gap-3 border-b px-3",
          dark ? "border-[#2b2f36] bg-[#252526] text-[#c5c5c5]" : "border-(--color-border-subtle) bg-[#f3f4f6] text-(--color-text-muted)",
        )}
      >
        <span className="flex min-w-0 items-center gap-1.5 text-[12px] font-medium">
          <Icon className="size-3.5 shrink-0 opacity-70" aria-hidden />
          <span className="truncate font-mono">{caption ?? lang.label}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {caption ? <span className="text-[11px] uppercase tracking-wide opacity-60">{lang.label}</span> : null}
          <button
            type="button"
            onClick={copy}
            aria-label={`Copy ${caption ?? lang.label}`}
            className={cn(
              "inline-flex h-6 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors",
              dark ? "hover:bg-white/10" : "hover:bg-black/5",
            )}
          >
            {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
            {copied ? "Copied" : "Copy"}
          </button>
        </span>
      </figcaption>
      <div className="overflow-auto" style={{ maxHeight }}>
        <SyntaxHighlighter
          language={lang.grammar}
          style={dark ? vscDarkPlus : oneLight}
          showLineNumbers={numbered}
          lineNumberStyle={{ minWidth: "2.25em", paddingRight: "1em", opacity: 0.45, userSelect: "none" }}
          customStyle={{
            margin: 0,
            padding: "12px 16px",
            background: "transparent",
            fontSize: 12.5,
            lineHeight: 1.65,
            overflow: "visible",
          }}
          codeTagProps={{
            style: {
              fontFamily: "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace",
              background: "transparent",
            },
          }}
        >
          {code}
        </SyntaxHighlighter>
      </div>
    </figure>
  );
}
