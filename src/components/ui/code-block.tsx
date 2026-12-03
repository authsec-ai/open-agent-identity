import { useState, type CSSProperties } from "react";
import { Check, Copy, FileCode2, SquareTerminal } from "lucide-react";
import { useTheme } from "next-themes";
import { PrismLight as SyntaxHighlighter } from "react-syntax-highlighter";
import bash from "react-syntax-highlighter/dist/esm/languages/prism/bash";
import batch from "react-syntax-highlighter/dist/esm/languages/prism/batch";
import docker from "react-syntax-highlighter/dist/esm/languages/prism/docker";
import go from "react-syntax-highlighter/dist/esm/languages/prism/go";
import ini from "react-syntax-highlighter/dist/esm/languages/prism/ini";
import javascript from "react-syntax-highlighter/dist/esm/languages/prism/javascript";
import json from "react-syntax-highlighter/dist/esm/languages/prism/json";
import markup from "react-syntax-highlighter/dist/esm/languages/prism/markup";
import powershell from "react-syntax-highlighter/dist/esm/languages/prism/powershell";
import python from "react-syntax-highlighter/dist/esm/languages/prism/python";
import typescript from "react-syntax-highlighter/dist/esm/languages/prism/typescript";
import yaml from "react-syntax-highlighter/dist/esm/languages/prism/yaml";

import { cn } from "@/lib/utils";

SyntaxHighlighter.registerLanguage("bash", bash);
SyntaxHighlighter.registerLanguage("batch", batch);
SyntaxHighlighter.registerLanguage("docker", docker);
SyntaxHighlighter.registerLanguage("javascript", javascript);
SyntaxHighlighter.registerLanguage("json", json);
SyntaxHighlighter.registerLanguage("markup", markup);
SyntaxHighlighter.registerLanguage("powershell", powershell);
SyntaxHighlighter.registerLanguage("go", go);
SyntaxHighlighter.registerLanguage("ini", ini);
SyntaxHighlighter.registerLanguage("python", python);
SyntaxHighlighter.registerLanguage("typescript", typescript);
SyntaxHighlighter.registerLanguage("yaml", yaml);

/**
 * Coding-agent prompts are Markdown-ish prose: headings, lists, links, `code`,
 * AUTHSEC_* setting names, and fenced code samples. This colours those parts,
 * and the fenced samples in their own language. Registered after go, python,
 * typescript and bash, which it embeds.
 */
type PrismLike = { languages: Record<string, unknown> };
function promptGrammar(Prism: PrismLike) {
  const fenced = (lang: string) => ({
    pattern: new RegExp(`^\`\`\`${lang}\\n[\\s\\S]*?^\`\`\`$`, "m"),
    greedy: true,
    inside: {
      fence: { pattern: /^```\w*$/m, alias: "punctuation" },
      rest: Prism.languages[lang],
    },
  });
  Prism.languages.prompt = {
    "code-go": fenced("go"),
    "code-python": fenced("python"),
    "code-typescript": fenced("typescript"),
    "code-bash": fenced("bash"),
    heading: { pattern: /^#{1,6} .+$/m, alias: "title" },
    "list-marker": { pattern: /^\s*(?:[-*]|\d+\.)(?=\s)/m, alias: "number" },
    "inline-code": { pattern: /`[^`\n]+`/, greedy: true, alias: "string" },
    url: { pattern: /https?:\/\/[^\s)`'",]+/, alias: "link" },
    "env-var": { pattern: /\bAUTHSEC_[A-Z_]+\b/, alias: "variable" },
    emphasis: { pattern: /\b(?:MUST|Never|Don't|Do not)\b/, alias: "important" },
  };
}
promptGrammar.displayName = "prompt";
promptGrammar.aliases = [] as string[];
SyntaxHighlighter.registerLanguage("prompt", promptGrammar);

/** Display names and highlighter grammars for the languages the console shows. */
const LANGUAGES: Record<string, { label: string; grammar: string }> = {
  bash: { label: "Terminal", grammar: "bash" },
  shell: { label: "Terminal", grammar: "bash" },
  go: { label: "Go", grammar: "go" },
  python: { label: "Python", grammar: "python" },
  typescript: { label: "TypeScript", grammar: "typescript" },
  yaml: { label: "YAML", grammar: "yaml" },
  dotenv: { label: ".env", grammar: "ini" },
  env: { label: ".env", grammar: "ini" },
  powershell: { label: "PowerShell", grammar: "powershell" },
  pwsh: { label: "PowerShell", grammar: "powershell" },
  cmd: { label: "Command Prompt", grammar: "batch" },
  javascript: { label: "JavaScript", grammar: "javascript" },
  json: { label: "JSON", grammar: "json" },
  xml: { label: "XML", grammar: "markup" },
  dockerfile: { label: "Dockerfile", grammar: "docker" },
  text: { label: "Text", grammar: "text" },
  prompt: { label: "Prompt", grammar: "prompt" },
};

const SHELL = new Set(["bash", "shell", "powershell", "pwsh", "cmd"]);

/**
 * Syntax colours from the AuthSec palette (theme/tokens.css): brand blue for
 * keywords, the success green for strings, amber for numbers, and the console's
 * muted text colour for comments and punctuation.
 */
interface Palette {
  text: string;
  comment: string;
  keyword: string;
  string: string;
  number: string;
  fn: string;
  type: string;
  punct: string;
  attr: string;
}

const LIGHT: Palette = {
  text: "#1c1e21",
  comment: "#80868b",
  keyword: "#1967d2",
  string: "#1a7f43",
  number: "#b45309",
  fn: "#8430ce",
  type: "#b06000",
  punct: "#5f6368",
  attr: "#185abc",
};

const DARK: Palette = {
  text: "#e8eaed",
  comment: "#9aa0a6",
  keyword: "#8ab4f8",
  string: "#5cd98a",
  number: "#f5b942",
  fn: "#c58af9",
  type: "#fcad70",
  punct: "#9aa0a6",
  attr: "#aecbfa",
};

function prismStyle(p: Palette): Record<string, CSSProperties> {
  const base: CSSProperties = { color: p.text, background: "transparent", textShadow: "none" };
  return {
    'code[class*="language-"]': base,
    'pre[class*="language-"]': base,
    comment: { color: p.comment },
    prolog: { color: p.comment },
    doctype: { color: p.comment },
    cdata: { color: p.comment },
    punctuation: { color: p.punct },
    operator: { color: p.punct },
    keyword: { color: p.keyword },
    builtin: { color: p.keyword },
    boolean: { color: p.number },
    number: { color: p.number },
    constant: { color: p.number },
    string: { color: p.string },
    char: { color: p.string },
    "template-string": { color: p.string },
    "attr-value": { color: p.string },
    function: { color: p.fn },
    decorator: { color: p.fn },
    annotation: { color: p.fn },
    "class-name": { color: p.type },
    property: { color: p.attr },
    "attr-name": { color: p.attr },
    key: { color: p.attr },
    variable: { color: p.attr },
    section: { color: p.keyword },
    tag: { color: p.keyword },
    // Prompts (see promptGrammar)
    title: { color: p.keyword, fontWeight: 600 },
    link: { color: p.attr, textDecoration: "underline", textUnderlineOffset: "2px" },
    important: { color: p.type, fontWeight: 600 },
  };
}

const LIGHT_STYLE = prismStyle(LIGHT);
const DARK_STYLE = prismStyle(DARK);

/** Prose-like content (prompts) wraps instead of scrolling sideways. */
const WRAP = new Set(["text", "prompt"]);

export interface CodeBlockProps {
  code: string;
  /** bash, go, python, typescript, yaml or dotenv. */
  language: string;
  /** A file name ("server.go"); shown before the language name. */
  title?: string;
  /** Off by default; turn on for long files people will discuss by line. */
  lineNumbers?: boolean;
  /** Scroll the code past this height (px). */
  maxHeight?: number;
  className?: string;
}

/**
 * A code sample in the AuthSec style: a rounded card with the language in its
 * header and a copy button, and the code on an inset panel.
 */
export function CodeBlock({ code, language, title, lineNumbers = false, maxHeight = 440, className }: CodeBlockProps) {
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  const [copied, setCopied] = useState(false);

  const lang = LANGUAGES[language] ?? { label: language, grammar: "text" };
  const shell = SHELL.has(language);
  const Icon = shell ? SquareTerminal : FileCode2;
  const name = title && title !== lang.label ? title : undefined;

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
        "m-0 rounded-xl border p-1.5",
        dark ? "border-[#2f333b] bg-[#131419]" : "border-[#d6dadf] bg-[#f1f3f4]",
        className,
      )}
    >
      <figcaption className="flex h-9 items-center justify-between gap-3 pr-1 pl-2.5">
        <span className={cn("flex min-w-0 items-center gap-2 text-[13px] font-semibold", dark ? "text-[#e8eaed]" : "text-[#1c1e21]")}>
          <Icon className={cn("size-4 shrink-0", dark ? "text-[#8ab4f8]" : "text-[#1a73e8]")} aria-hidden />
          {name ? (
            <>
              <span className="truncate font-mono text-[12.5px]">{name}</span>
              <span className={cn("font-normal", dark ? "text-[#9aa0a6]" : "text-[#5f6368]")}>{lang.label}</span>
            </>
          ) : (
            <span>{lang.label}</span>
          )}
        </span>
        <button
          type="button"
          onClick={copy}
          aria-label={copied ? "Copied" : `Copy ${name ?? lang.label}`}
          title={copied ? "Copied" : "Copy"}
          className={cn(
            "grid size-7 shrink-0 place-items-center rounded-md transition-colors",
            dark ? "text-[#9aa0a6] hover:bg-white/10 hover:text-[#e8eaed]" : "text-[#5f6368] hover:bg-black/5 hover:text-[#1c1e21]",
          )}
        >
          {copied ? <Check className="size-4 text-[#22c55e]" /> : <Copy className="size-4" />}
        </button>
      </figcaption>
      <div
        className={cn(
          "overflow-auto rounded-lg border",
          dark ? "border-[#24272e] bg-[#0c0d0f]" : "border-[#e3e6ea] bg-white",
        )}
        style={{ maxHeight }}
      >
        <SyntaxHighlighter
          language={lang.grammar}
          style={dark ? DARK_STYLE : LIGHT_STYLE}
          showLineNumbers={lineNumbers}
          lineNumberStyle={{ minWidth: "2.25em", paddingRight: "1em", opacity: 0.45, userSelect: "none" }}
          customStyle={{
            margin: 0,
            padding: "16px 20px",
            background: "transparent",
            fontSize: 13,
            lineHeight: 1.7,
            overflow: "visible",
            ...(WRAP.has(language) ? { whiteSpace: "pre-wrap", wordBreak: "break-word" } : {}),
          }}
          // The highlighter's line wrapping flattens nested tokens and drops their colours, which
          // would leave a prompt's embedded code samples uncoloured; prompts wrap with CSS instead.
          wrapLongLines={WRAP.has(language) && language !== "prompt"}
          codeTagProps={{
            style: {
              fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace",
              background: "transparent",
              ...(WRAP.has(language) ? { whiteSpace: "pre-wrap", wordBreak: "break-word" } : {}),
            },
          }}
        >
          {code}
        </SyntaxHighlighter>
      </div>
    </figure>
  );
}

/**
 * Just the highlighted code, with no card around it: for places that draw their
 * own frame, such as the editor in "Show me how it's done".
 */
export function HighlightedCode({
  code,
  language,
  dark,
  lineNumbers = false,
  fontSize = 13,
}: {
  code: string;
  language: string;
  dark: boolean;
  lineNumbers?: boolean;
  fontSize?: number;
}) {
  const lang = LANGUAGES[language] ?? { label: language, grammar: "text" };
  return (
    <SyntaxHighlighter
      language={lang.grammar}
      style={dark ? DARK_STYLE : LIGHT_STYLE}
      showLineNumbers={lineNumbers}
      lineNumberStyle={{ minWidth: "2.25em", paddingRight: "1em", opacity: 0.4, userSelect: "none" }}
      customStyle={{ margin: 0, padding: 0, background: "transparent", fontSize, lineHeight: 1.7, overflow: "visible" }}
      codeTagProps={{
        style: {
          fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace",
          background: "transparent",
        },
      }}
    >
      {code}
    </SyntaxHighlighter>
  );
}
