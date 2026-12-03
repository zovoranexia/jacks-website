import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { parseBlocks, type Block, type Inline } from "@/lib/cms-markdown";

const LINK = "font-semibold text-brand-ink underline underline-offset-2 hover:text-ink";

function Inlines({ parts }: { parts: Inline[] }): ReactNode {
  return parts.map((p, i) => {
    if (p.kind === "bold") return <strong key={i} className="font-semibold text-ink">{p.text}</strong>;
    if (p.kind !== "link") return <span key={i}>{p.text}</span>;
    if (p.href.startsWith("/")) return <Link key={i} href={p.href} className={LINK}>{p.text}</Link>;
    const external = p.href.startsWith("https:");
    return <a key={i} href={p.href} className={LINK} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{p.text}</a>;
  });
}

function renderBlock(b: Block, i: number) {
  switch (b.kind) {
    case "h2":
      return <h2 key={i} className="!mt-10 border-b border-neutral-200 pb-2 font-display text-lg font-bold uppercase tracking-tight text-ink md:text-xl"><Inlines parts={b.inline} /></h2>;
    case "h3":
      return <h3 key={i} className="!mt-6 font-display text-base font-bold text-ink"><Inlines parts={b.inline} /></h3>;
    case "ul":
      return (
        <ul key={i} className="list-disc space-y-2 pl-5 marker:text-brand">
          {b.items.map((it, j) => <li key={j}><Inlines parts={it} /></li>)}
        </ul>
      );
    case "table":
      return (
        <div key={i} className="overflow-x-auto rounded-xl border border-neutral-200">
          <table className="w-full min-w-[18rem] text-left text-sm">
            <thead className="bg-surface text-xs font-bold uppercase tracking-wide text-ink">
              <tr>{b.head.map((c, j) => <th key={j} scope="col" className="px-4 py-3"><Inlines parts={c} /></th>)}</tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 tabular-nums">
              {b.rows.map((r, j) => (
                <tr key={j} className="odd:bg-white even:bg-neutral-50/60">
                  {r.map((c, k) => <td key={k} className={`px-4 py-2.5 ${k === 0 ? "font-semibold text-ink" : ""}`}><Inlines parts={c} /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    default:
      return <p key={i} className="whitespace-pre-line"><Inlines parts={b.inline} /></p>;
  }
}

/** Renders a CMS page body (headings, paragraphs, bullet lists, tables, links) without ever injecting HTML. */
export function CmsBody({ text }: { text: string }) {
  return <div className="space-y-4 text-sm leading-relaxed text-ink/90">{parseBlocks(text).map(renderBlock)}</div>;
}
