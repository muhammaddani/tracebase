"use client";

import type { ReactNode } from "react";

type MarkdownContentProps = {
  content: string;
  citationCount?: number;
  onSelectCitation?: (index: number) => void;
};

type Block =
  | { type: "heading"; level: number; text: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] }
  | { type: "code"; content: string }
  | { type: "paragraph"; text: string };

function parseBlocks(raw: string): Block[] {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith("```")) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: "code", content: codeLines.join("\n") });
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({ type: "heading", level: headingMatch[1].length, text: headingMatch[2] });
      i += 1;
      continue;
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
        i += 1;
      }
      blocks.push({ type: "ul", items });
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push({ type: "ol", items });
      continue;
    }

    const paragraphLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !lines[i].trim().startsWith("```") &&
      !/^(#{1,3})\s+/.test(lines[i].trim()) &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paragraphLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ type: "paragraph", text: paragraphLines.join("\n") });
  }

  return blocks;
}

function renderInline(
  text: string,
  citationCount: number,
  onSelectCitation?: (index: number) => void,
): ReactNode[] {
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*|\[(\d+)\])/g;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let key = 0;

  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      nodes.push(text.slice(lastIndex, start));
    }

    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={key++} className="font-semibold text-slate-900">
          {renderInline(token.slice(2, -2), citationCount, onSelectCitation)}
        </strong>,
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={key++}
          className="rounded bg-white/90 px-1.5 py-0.5 font-mono text-[12px] text-indigo-800 ring-1 ring-indigo-100"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(
        <em key={key++} className="italic">
          {token.slice(1, -1)}
        </em>,
      );
    } else if (match[2]) {
      const citationIdx = Number(match[2]) - 1;
      if (onSelectCitation && citationIdx >= 0 && citationIdx < citationCount) {
        nodes.push(
          <button
            key={key++}
            type="button"
            onClick={() => onSelectCitation(citationIdx)}
            className="mx-0.5 inline-flex items-center rounded bg-indigo-100 px-1.5 py-0.5 align-baseline text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-600 hover:text-white"
            title={`Inspect source [${citationIdx + 1}]`}
          >
            [{citationIdx + 1}]
          </button>,
        );
      } else {
        nodes.push(token);
      }
    }

    lastIndex = start + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

export function MarkdownContent({
  content,
  citationCount = 0,
  onSelectCitation,
}: MarkdownContentProps) {
  const blocks = parseBlocks(content);

  return (
    <div className="space-y-3 text-sm leading-7 text-slate-800">
      {blocks.map((block, index) => {
        if (block.type === "heading") {
          const sizeClass =
            block.level === 1
              ? "text-base font-bold text-slate-900"
              : block.level === 2
                ? "text-sm font-bold text-slate-900"
                : "text-sm font-semibold text-slate-900";
          return (
            <p key={index} className={sizeClass}>
              {renderInline(block.text, citationCount, onSelectCitation)}
            </p>
          );
        }

        if (block.type === "code") {
          return (
            <pre
              key={index}
              className="overflow-x-auto rounded-xl bg-slate-900 p-3.5 font-mono text-xs leading-6 text-slate-100"
            >
              <code>{block.content}</code>
            </pre>
          );
        }

        if (block.type === "ul") {
          return (
            <ul key={index} className="list-disc space-y-1.5 pl-5">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>{renderInline(item, citationCount, onSelectCitation)}</li>
              ))}
            </ul>
          );
        }

        if (block.type === "ol") {
          return (
            <ol key={index} className="list-decimal space-y-1.5 pl-5">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>{renderInline(item, citationCount, onSelectCitation)}</li>
              ))}
            </ol>
          );
        }

        return (
          <p key={index} className="whitespace-pre-line">
            {renderInline(block.text, citationCount, onSelectCitation)}
          </p>
        );
      })}
    </div>
  );
}
