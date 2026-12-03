/**
 * A deliberately tiny, SAFE subset of Markdown for CMS page bodies (Backoffice → Pages). It never produces HTML:
 * the parser returns plain data and the renderer builds React elements from it, so an editor can't inject script.
 *
 *   ## Heading / ### Sub-heading          - bullet list (consecutive lines)
 *   **bold**   [link text](https://… | /path | mailto:… | tel:…)
 *   | A | B |   tables (first row = header, second row = ---)
 *   blank line = new paragraph; a single line break inside a paragraph is kept.
 */

export type Inline = { kind: "text"; text: string } | { kind: "bold"; text: string } | { kind: "link"; text: string; href: string };

export type Block =
  | { kind: "h2" | "h3"; inline: Inline[] }
  | { kind: "p"; inline: Inline[] }
  | { kind: "ul"; items: Inline[][] }
  | { kind: "table"; head: Inline[][]; rows: Inline[][][] };

/** Only same-site paths, https, mailto and tel are allowed — never javascript:, data:, protocol-relative, etc. */
export function safeHref(href: string): string | null {
  const h = href.trim();
  if (/^\/(?!\/)[^\s\\]*$/.test(h)) return h;
  if (/^https:\/\/[^\s]+$/i.test(h)) return h;
  if (/^mailto:[^\s]+$/i.test(h) || /^tel:[+\d()-]+$/i.test(h)) return h;
  return null;
}

const INLINE = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;

export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of src.matchAll(INLINE)) {
    if (m.index! > last) out.push({ kind: "text", text: src.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ kind: "bold", text: m[1] });
    else {
      const href = safeHref(m[3]!);
      out.push(href ? { kind: "link", text: m[2]!, href } : { kind: "text", text: m[2]! });
    }
    last = m.index! + m[0].length;
  }
  if (last < src.length) out.push({ kind: "text", text: src.slice(last) });
  return out;
}

const cells = (line: string) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
const isSeparator = (line: string) => /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(line);

export function parseBlocks(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) { i++; continue; }

    const h = /^(#{2,3})\s+(.+?)\s*#*\s*$/.exec(line);
    if (h) { blocks.push({ kind: h[1] === "##" ? "h2" : "h3", inline: parseInline(h[2]!) }); i++; continue; }

    if (/^\s*[-*•]\s+/.test(line)) {
      const items: Inline[][] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i]!)) items.push(parseInline(lines[i++]!.replace(/^\s*[-*•]\s+/, "")));
      blocks.push({ kind: "ul", items });
      continue;
    }

    if (line.trim().startsWith("|")) {
      const rows: string[] = [];
      while (i < lines.length && lines[i]!.trim().startsWith("|")) rows.push(lines[i++]!);
      const body = rows.filter((r) => !isSeparator(r));
      const [head, ...rest] = body;
      if (head) blocks.push({ kind: "table", head: cells(head).map(parseInline), rows: rest.map((r) => cells(r).map(parseInline)) });
      continue;
    }

    const para: string[] = [];
    while (i < lines.length && lines[i]!.trim() && !/^(#{2,3}\s|\s*[-*•]\s|\s*\|)/.test(lines[i]!)) para.push(lines[i++]!.trim());
    blocks.push({ kind: "p", inline: parseInline(para.join("\n")) });
  }
  return blocks;
}
