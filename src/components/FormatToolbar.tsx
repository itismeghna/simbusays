"use client";

import type { RefObject } from "react";

type Edit = { text: string; selStart: number; selEnd: number };

/** Wraps the selection (or a placeholder) in a marker, e.g. **bold**. */
export function wrapSelection(text: string, start: number, end: number, marker: string, placeholder: string): Edit {
  const selected = text.slice(start, end);
  const before = text.slice(0, start);
  const after = text.slice(end);
  // Pressing it again on already-wrapped words takes the formatting off.
  if (before.endsWith(marker) && after.startsWith(marker) && selected) {
    return {
      text: before.slice(0, -marker.length) + selected + after.slice(marker.length),
      selStart: start - marker.length,
      selEnd: end - marker.length,
    };
  }
  const inner = selected || placeholder;
  return {
    text: before + marker + inner + marker + after,
    selStart: start + marker.length,
    selEnd: start + marker.length + inner.length,
  };
}

/** Puts a marker at the start of every selected line, e.g. "## " or "- ". */
export function prefixLines(text: string, start: number, end: number, prefix: string | "numbered"): Edit {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  const nextBreak = text.indexOf("\n", end);
  const lineEnd = nextBreak === -1 ? text.length : nextBreak;
  const lines = text.slice(lineStart, lineEnd).split("\n");
  const pattern = prefix === "numbered" ? /^\d+\.\s/ : new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
  const allHave = lines.every((l) => pattern.test(l) || l.trim() === "");
  const changed = lines
    .map((l, i) => {
      if (l.trim() === "") return l;
      // Headings replace each other rather than stacking up.
      const bare = l.replace(/^(#{1,6}\s|>\s|-\s|\d+\.\s)/, "");
      if (allHave) return bare;
      return (prefix === "numbered" ? `${i + 1}. ` : prefix) + bare;
    })
    .join("\n");
  return {
    text: text.slice(0, lineStart) + changed + text.slice(lineEnd),
    selStart: lineStart,
    selEnd: lineStart + changed.length,
  };
}

/** Drops a block (a photo, a divider) onto its own lines at the cursor. */
export function insertBlock(text: string, at: number, block: string): Edit {
  const before = text.slice(0, at).replace(/\s*$/, "");
  const after = text.slice(at).replace(/^\s*/, "");
  const head = before ? `${before}\n\n` : "";
  const next = `${head}${block}${after ? `\n\n${after}` : "\n\n"}`;
  const cursor = head.length + block.length + 2;
  return { text: next, selStart: cursor, selEnd: cursor };
}

const BUTTON = "h-8 min-w-8 px-2 inline-flex items-center justify-center rounded-md text-sm text-muted hover:text-ink hover:bg-subtle disabled:opacity-40";

export default function FormatToolbar({
  textarea,
  value,
  onChange,
  onAddPhoto,
  disabled,
}: {
  textarea: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (next: string) => void;
  onAddPhoto: () => void;
  disabled?: boolean;
}) {
  function apply(make: (text: string, start: number, end: number) => Edit) {
    const el = textarea.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const edit = make(value, start, end);
    onChange(edit.text);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(edit.selStart, edit.selEnd);
    });
  }

  const tools: { label: string; title: string; run: () => void; className?: string }[] = [
    { label: "B", title: "Bold (⌘B)", className: "font-bold", run: () => apply((t, s, e) => wrapSelection(t, s, e, "**", "bold words")) },
    { label: "I", title: "Italic (⌘I)", className: "italic font-display", run: () => apply((t, s, e) => wrapSelection(t, s, e, "*", "italic words")) },
    { label: "H", title: "Heading", className: "font-display font-semibold", run: () => apply((t, s, e) => prefixLines(t, s, e, "## ")) },
    { label: "h", title: "Small heading", className: "font-display font-semibold text-xs", run: () => apply((t, s, e) => prefixLines(t, s, e, "### ")) },
    { label: "“ ”", title: "Quote", className: "font-display", run: () => apply((t, s, e) => prefixLines(t, s, e, "> ")) },
    { label: "•", title: "Bullet list", className: "text-lg leading-none", run: () => apply((t, s, e) => prefixLines(t, s, e, "- ")) },
    { label: "1.", title: "Numbered list", className: "text-xs font-medium", run: () => apply((t, s, e) => prefixLines(t, s, e, "numbered")) },
    {
      label: "Link",
      title: "Link",
      className: "text-xs font-medium underline underline-offset-2",
      run: () =>
        apply((t, s, e) => {
          const words = t.slice(s, e) || "link words";
          const next = `${t.slice(0, s)}[${words}](https://)${t.slice(e)}`;
          const urlStart = s + words.length + 3;
          return { text: next, selStart: urlStart, selEnd: urlStart + 8 };
        }),
    },
    { label: "—", title: "Divider", run: () => apply((t, s) => insertBlock(t, s, "---")) },
  ];

  return (
    <div className="flex flex-wrap items-center gap-0.5" role="toolbar" aria-label="Formatting">
      {tools.map((tool) => (
        <button
          key={tool.title}
          type="button"
          title={tool.title}
          aria-label={tool.title}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={tool.run}
          className={`${BUTTON} ${tool.className ?? ""}`}
        >
          {tool.label}
        </button>
      ))}
      <span className="w-px h-5 bg-line mx-1" aria-hidden="true" />
      <button
        type="button"
        title="Add a photo here"
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onAddPhoto}
        className={`${BUTTON} gap-1.5 px-2.5 text-xs font-medium`}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="w-4 h-4" aria-hidden="true">
          <rect x="3" y="5" width="18" height="14" rx="2.5" />
          <circle cx="9" cy="10" r="1.8" />
          <path d="M21 16l-5.5-5.5L6 19" strokeLinejoin="round" />
        </svg>
        Photo
      </button>
    </div>
  );
}
