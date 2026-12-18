const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };

/** Rich-text HTML as one line of plain text, for previews (cards, lists). */
export function stripHtml(html: string) {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, name: string) => ENTITIES[name])
    .replace(/\s+/g, " ")
    .trim();
}

/** Plain text that keeps one line per paragraph, heading or list item. */
export function htmlLines(html: string) {
  return html.replace(/<\/(p|h\d|li)>/g, "</$1>\n").split("\n").map(stripHtml).filter(Boolean).join("\n");
}
