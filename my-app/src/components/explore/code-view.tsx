"use client";

import { Highlight, Prism, themes } from "prism-react-renderer";
import { memo } from "react";

const EXTENSION_LANGUAGE: Record<string, string> = {
  ts: "typescript",
  mts: "typescript",
  cts: "typescript",
  tsx: "tsx",
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  jsx: "jsx",
  json: "json",
  jsonc: "json",
  py: "python",
  go: "go",
  rs: "rust",
  c: "c",
  h: "c",
  cc: "cpp",
  cpp: "cpp",
  cxx: "cpp",
  hpp: "cpp",
  kt: "kotlin",
  kts: "kotlin",
  swift: "swift",
  css: "css",
  scss: "css",
  sass: "css",
  less: "css",
  html: "markup",
  htm: "markup",
  vue: "markup",
  svelte: "markup",
  xml: "markup",
  svg: "markup",
  md: "markdown",
  mdx: "markdown",
  yml: "yaml",
  yaml: "yaml",
  sql: "sql",
  graphql: "graphql",
  gql: "graphql",
};

function resolveLanguage(
  extension: string | null | undefined,
  language: string | null | undefined,
): string {
  const normalizedExtension = extension
    ? extension.toLowerCase().replace(/^\./, "")
    : "";
  const normalizedName = language ? language.toLowerCase() : "";

  const candidate =
    EXTENSION_LANGUAGE[normalizedExtension] ||
    normalizedName ||
    "plain";

  return Prism.languages[candidate] ? candidate : "plain";
}

interface CodeViewProps {
  code: string;
  extension?: string | null;
  language?: string | null;
  highlightLine?: number | null;
}

/**
 * Renders source with a VS Code Dark+ palette. Lines keep stable ids so the
 * surrounding UI can scroll to and highlight a specific line.
 */
export const CodeView = memo(function CodeView({
  code,
  extension,
  language,
  highlightLine = null,
}: CodeViewProps) {
  const resolved = resolveLanguage(extension, language);

  return (
    <Highlight theme={themes.vsDark} code={code} language={resolved}>
      {({ tokens, getTokenProps }) => (
        <pre
          className="min-w-max bg-[#1e1e1e] p-3.5 font-mono text-[11.5px] leading-5 text-[#d4d4d4]"
          aria-label="Source code"
        >
          {tokens.map((line, index) => {
            const lineNumber = index + 1;
            const isHighlighted = highlightLine === lineNumber;

            return (
              <span
                key={lineNumber}
                id={`file-line-${lineNumber}`}
                className={`block ${
                  isHighlighted ? "bg-accent/[0.28] text-foreground" : ""
                }`}
              >
                <span className="mr-3 inline-block w-10 shrink-0 text-right text-[#858585] select-none">
                  {lineNumber}
                </span>
                {line.length === 0 ? (
                  " "
                ) : (
                  line.map((token, key) => (
                    <span key={key} {...getTokenProps({ token })} />
                  ))
                )}
              </span>
            );
          })}
        </pre>
      )}
    </Highlight>
  );
});
