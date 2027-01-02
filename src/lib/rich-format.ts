import { Marked } from "marked";
import TurndownService from "turndown";
import { PHOTO_PREFIX } from "./post-format";

/**
 * The editor shows a post as formatted text with real pictures, but posts are
 * still saved in the same small Markdown format as before (see post-format.ts).
 * These two functions translate between the two.
 */

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const marked = new Marked({
  gfm: true,
  breaks: true, // one Enter is a new line, as on the post page
  renderer: {
    // Anything that looks like HTML in a post is just words, never markup.
    html: ({ text }) => escapeHtml(text),
  },
});

/** Saved post text → HTML the editor can load. */
export function markdownToEditorHtml(markdown: string): string {
  const html = marked.parse(markdown.replace(/\r\n/g, "\n"), { async: false }) as string;
  // A picture on its own line is its own block, not a picture inside an empty paragraph.
  return html.replace(/<p>\s*(<img src="photo:[^"]*"[^>]*>)\s*<\/p>/g, "$1");
}

function makeTurndown() {
  const turndown = new TurndownService({
    headingStyle: "atx",
    bulletListMarker: "-",
    emDelimiter: "*",
    strongDelimiter: "**",
    hr: "---",
    br: "",
  });
  turndown.remove(["style", "script"]);
  turndown.addRule("photo", {
    filter: (node) => node.nodeName === "FIGURE" && (node as HTMLElement).hasAttribute("data-photo"),
    replacement: (_content, node) => {
      const el = node as HTMLElement;
      const caption = (el.getAttribute("data-caption") ?? "").replace(/[[\]\n]/g, " ").trim();
      return `\n\n![${caption}](${PHOTO_PREFIX}${el.getAttribute("data-photo")})\n\n`;
    },
  });
  // Tight lists: "- item" lines with no blank lines between them.
  turndown.addRule("listItem", {
    filter: "li",
    replacement: (content, node) => {
      const parent = node.parentNode as HTMLElement | null;
      let prefix = "- ";
      if (parent?.nodeName === "OL") {
        const start = Number(parent.getAttribute("start") ?? 1);
        prefix = `${start + Array.prototype.indexOf.call(parent.children, node)}. `;
      }
      const text = content
        .replace(/^\n+/, "")
        .replace(/\s+$/, "")
        .replace(/\n\s*\n/g, "\n")
        .replace(/\n/g, `\n${" ".repeat(prefix.length)}`);
      return prefix + text + (node.nextSibling ? "\n" : "");
    },
  });
  turndown.addRule("headings", {
    filter: ["h1", "h2", "h3", "h4", "h5", "h6"],
    replacement: (content, node) => {
      const level = Number(node.nodeName.charAt(1)) <= 2 ? "##" : "###";
      return `\n\n${level} ${content.trim()}\n\n`;
    },
  });
  return turndown;
}

let turndown: TurndownService | null = null;

/** Editor HTML → the text that gets saved. */
export function editorHtmlToMarkdown(html: string): string {
  turndown ??= makeTurndown();
  return turndown
    .turndown(html)
    .replace(/\u00a0/g, " ")
    .replace(/^(\s*)([-*+]|\d+\.)\s{2,}/gm, "$1$2 ") // "-   item" → "- item"
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
