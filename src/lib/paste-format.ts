/**
 * Turns formatted text copied from elsewhere (a doc, an email, a web page)
 * into the post format, so headings, bold, italics, lists, quotes and links
 * survive the paste. Pictures can't come along this way; the editor says so.
 */

const FORMATTING = /<(h[1-6]|strong|b|em|i|ul|ol|li|blockquote|a)[\s>]/i;

export function hasFormatting(html: string): boolean {
  return FORMATTING.test(html);
}

export function hasPictures(html: string): boolean {
  return /<img[\s>]/i.test(html);
}

export async function htmlToPostText(html: string): Promise<string> {
  const { default: TurndownService } = await import("turndown");
  const turndown = new TurndownService({
    headingStyle: "atx",
    bulletListMarker: "-",
    emDelimiter: "*",
    strongDelimiter: "**",
    hr: "---",
  });
  turndown.remove(["style", "script", "meta", "title"]);
  // Pictures can't be carried over from a paste, so they're left out (the editor explains).
  turndown.addRule("noPictures", { filter: "img", replacement: () => "" });
  // The post has one big title, so headings start at ## and stop at ###.
  turndown.addRule("headings", {
    filter: ["h1", "h2", "h3", "h4", "h5", "h6"],
    replacement: (content, node) => {
      const level = Number(node.nodeName.charAt(1)) <= 2 ? "##" : "###";
      return `\n\n${level} ${content.trim()}\n\n`;
    },
  });

  // Google Docs wraps everything in a "not bold" <b>; unwrap it so the whole paste isn't bold.
  const cleaned = html.replace(/<b\b[^>]*id="docs-internal-guid[^"]*"[^>]*>([\s\S]*?)<\/b>/gi, "$1");

  return turndown
    .turndown(cleaned)
    .replace(/\u00a0/g, " ")
    .replace(/^(\s*)([-*+]|\d+\.)\s{2,}/gm, "$1$2 ") // "-   item" becomes "- item"
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
