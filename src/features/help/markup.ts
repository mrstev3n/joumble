/**
 * The small text format of the help articles, so that both languages of an
 * article read as plain prose in the source.
 *
 *   ## Titre de section {#ancre}   a section; the anchor stays the same in both languages
 *   - élément                      a list item (consecutive lines make one list)
 *   [texte](/aide/article#ancre)   a link, inline
 *   « Libellé »                    kept as is: interface labels are quoted, never bolded
 *
 * Paragraphs are separated by a blank line.
 */
export type Inline = { text: string } | { text: string; href: string };
export type Block =
  | { kind: "heading"; id: string; text: string }
  | { kind: "paragraph"; content: Inline[] }
  | { kind: "list"; items: Inline[][] };

const link = /\[([^\]]+)\]\(([^)\s]+)\)/g;

/** French spacing: a guillemet or a « ; : ? ! » never ends up alone on a line. */
export const typeset = (text: string) =>
  text
    .replace(/« /g, "«\u00a0")
    .replace(/ »/g, "\u00a0»")
    .replace(/ ([;:?!])/g, "\u202f$1");

export function parseInline(raw: string): Inline[] {
  const source = typeset(raw);
  const out: Inline[] = [];
  let last = 0;
  for (const match of source.matchAll(link)) {
    if (match.index > last) out.push({ text: source.slice(last, match.index) });
    out.push({ text: match[1], href: match[2] });
    last = match.index + match[0].length;
  }
  if (last < source.length) out.push({ text: source.slice(last) });
  return out;
}

export function parse(source: string): Block[] {
  const blocks: Block[] = [];
  for (const chunk of source.trim().split(/\n\s*\n/)) {
    const lines = chunk
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    if (!lines.length) continue;
    const heading = lines[0].match(/^##\s+(.+?)\s*\{#([a-z0-9-]+)\}$/);
    if (heading) {
      blocks.push({
        kind: "heading",
        id: heading[2],
        text: typeset(heading[1]),
      });
      if (lines.length > 1) blocks.push(...parse(lines.slice(1).join("\n")));
      continue;
    }
    if (lines.every((line) => line.startsWith("- "))) {
      blocks.push({
        kind: "list",
        items: lines.map((line) => parseInline(line.slice(2))),
      });
      continue;
    }
    blocks.push({ kind: "paragraph", content: parseInline(lines.join(" ")) });
  }
  return blocks;
}

/** Section anchors of a parsed article, in order. */
export const anchors = (blocks: Block[]) =>
  blocks.flatMap((block) => (block.kind === "heading" ? [block.id] : []));

/** Plain text of an article, for the search. */
export const plainText = (blocks: Block[]) =>
  blocks
    .map((block) =>
      block.kind === "heading"
        ? block.text
        : block.kind === "paragraph"
          ? block.content.map((part) => part.text).join("")
          : block.items
              .map((item) => item.map((part) => part.text).join(""))
              .join(" "),
    )
    .join(" ");

/** Every link target written in an article. */
export const links = (blocks: Block[]) =>
  blocks.flatMap((block) => {
    const parts =
      block.kind === "paragraph"
        ? block.content
        : block.kind === "list"
          ? block.items.flat()
          : [];
    return parts.flatMap((part) => ("href" in part ? [part.href] : []));
  });
