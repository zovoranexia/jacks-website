import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { parseBlocks, type Block, type Inline } from "@/lib/cms-markdown";

/** Justified from tablet width up only: on a phone the lines are too short and justification opens ugly gaps. */
const JUSTIFY = "md:text-justify md:[hyphens:auto]";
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

const plain = (parts: Inline[]) => parts.map((x) => x.text).join("");
const amount = (parts: Inline[]) => Number(plain(parts).replace(/[^0-9.]/g, "")) || 0;

/**
 * A two-column "A = B" table (e.g. Rewards points → value) shown as a grid of cards instead of table rows.
 * The fill rises with the value, so the ladder of rewards reads at a glance, and the largest reward is dark.
 */
function PointsTiles({ head, rows }: { head: Inline[][]; rows: Inline[][][] }) {
  const top = Math.max(...rows.map((r) => amount(r[1]!)));
  const legend = `${plain(head[0]!)} → ${plain(head[1]!)}`;
  return (
    <div>
      <p className="mb-3 text-xs font-bold uppercase tracking-wide text-muted">{legend}</p>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
        {rows.map((r, i) => {
          const share = top > 0 ? amount(r[1]!) / top : 0;
          const biggest = share === 1;
          return (
            <li
              key={i}
              className={`relative overflow-hidden rounded-2xl border p-4 text-center transition duration-200 hover:-translate-y-0.5 hover:shadow-lg motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${biggest ? "border-ink bg-ink text-white" : "border-neutral-200"}`}
              style={biggest ? undefined : { backgroundImage: `linear-gradient(to top, rgba(154,201,43,${(0.1 + share * 0.5).toFixed(2)}), #fff 85%)` }}
            >
              <span className="sr-only">{plain(r[0]!)} {plain(head[0]!)} = {plain(r[1]!)}</span>
              <span aria-hidden className="block font-display text-xl font-extrabold tabular-nums leading-none sm:text-2xl">{plain(r[0]!)}</span>
              <span aria-hidden className={`mx-auto my-2.5 flex h-6 w-6 items-center justify-center rounded-full text-sm font-bold leading-none ${biggest ? "bg-white/15 text-brand" : "bg-white text-brand-ink shadow-sm ring-1 ring-black/5"}`}>=</span>
              <span aria-hidden className={`block font-display text-xl font-extrabold tabular-nums leading-none sm:text-2xl ${biggest ? "text-brand" : "text-brand-ink"}`}>{plain(r[1]!)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

interface Options { justify: boolean; tiles: boolean }

function renderBlock(b: Block, i: number, { justify, tiles }: Options) {
  switch (b.kind) {
    case "h2":
      return <h2 key={i} className="!mt-10 border-b border-neutral-200 pb-2 font-display text-lg font-bold uppercase tracking-tight text-ink md:text-xl"><Inlines parts={b.inline} /></h2>;
    case "h3":
      return <h3 key={i} className="!mt-6 font-display text-base font-bold text-ink"><Inlines parts={b.inline} /></h3>;
    case "ul":
      return (
        <ul key={i} className="list-disc space-y-2 pl-5 marker:text-brand">
          {b.items.map((it, j) => <li key={j} className={justify ? JUSTIFY : undefined}><Inlines parts={it} /></li>)}
        </ul>
      );
    case "table":
      if (tiles && b.head.length === 2 && b.rows.length > 0 && b.rows.every((r) => r.length === 2)) return <PointsTiles key={i} head={b.head} rows={b.rows} />;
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
      return <p key={i} className={`whitespace-pre-line ${justify ? JUSTIFY : ""}`}><Inlines parts={b.inline} /></p>;
  }
}

/**
 * Renders a CMS page body (headings, paragraphs, bullet lists, tables, links) without ever injecting HTML.
 * `justify` aligns paragraphs and list items to both edges (from tablet width up); headings and tables stay left-aligned.
 * `tiles` shows two-column tables as a grid of cards (used for the Rewards points ladder); other tables stay tables.
 */
export function CmsBody({ text, justify = false, tiles = false }: { text: string; justify?: boolean; tiles?: boolean }) {
  return <div className="space-y-4 text-sm leading-relaxed text-ink/90">{parseBlocks(text).map((b, i) => renderBlock(b, i, { justify, tiles }))}</div>;
}
