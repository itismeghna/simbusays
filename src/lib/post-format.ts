/**
 * Posts are written in a small, friendly subset of Markdown:
 *   **bold**, *italic*, ## Heading, ### Small heading, > quote, - list, 1. list,
 *   [link](https://…), --- (a divider)
 * and photos are placed with ![optional caption](photo:FILE-NAME), where
 * FILE-NAME is the photo's file name in storage. Photos that aren't placed in
 * the text still show at the top of the post, as they always have.
 */

export const PHOTO_PREFIX = "photo:";

/** The short name a stored photo goes by inside a post's text. */
export function photoName(url: string): string {
  return decodeURIComponent(url.split("?")[0].split("/").pop() ?? "");
}

/** Every photo name the text places inline. */
export function placedPhotoNames(body: string): Set<string> {
  const names = new Set<string>();
  for (const match of body.matchAll(/!\[[^\]]*\]\(photo:([^)\s]+)\)/g)) names.add(match[1]);
  return names;
}

/** Plain words only, for excerpts and reading time. */
export function stripFormatting(body: string): string {
  return body
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ") // photos
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1") // links keep their words
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "") // headings, quotes, list markers
    .replace(/^\s*([-*_])(\s*\1){2,}\s*$/gm, " ") // dividers
    .replace(/(\*\*|__)(.+?)\1/g, "$2") // bold
    .replace(/(^|[^\w*])[*_]([^*_\n]+)[*_](?=[^\w*]|$)/g, "$1$2"); // italic
}
