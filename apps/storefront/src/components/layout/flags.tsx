import type { ReactNode } from "react";

/**
 * Small inline flags for the language menu, one per supported language (the flag of the country most associated with
 * it — English shows the UK flag). Drawn as simplified SVG on a 32×24 grid so they work offline and on every OS
 * (flag emoji don't render on Windows). Detailed emblems (Portugal, Cambodia) are deliberately reduced to their silhouette.
 */

/** Points of an n-pointed star, one point facing `rot` degrees (-90 = up, 180 = left). */
const star = (cx: number, cy: number, R: number, r: number, n = 5, rot = -90) =>
  Array.from({ length: n * 2 }, (_, i) => {
    const a = ((rot + (i * 180) / n) * Math.PI) / 180;
    const rad = i % 2 === 0 ? R : r;
    return `${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`;
  }).join(" ");

const stripes = (colors: string[], heights: number[]) => {
  let y = 0;
  return heights.map((h, i) => {
    const el = <rect key={i} y={y} width="32" height={h} fill={colors[i]} />;
    y += h;
    return el;
  });
};

const PH_RAYS = Array.from({ length: 8 }, (_, i) => {
  const a = (i * Math.PI) / 4;
  return { x1: 6.9 + 2.9 * Math.cos(a), y1: 12 + 2.9 * Math.sin(a), x2: 6.9 + 4.2 * Math.cos(a), y2: 12 + 4.2 * Math.sin(a) };
});

const MY_STRIPES = Array.from({ length: 14 }, (_, i) => <rect key={i} y={(i * 24) / 14} width="32" height={24 / 14 + 0.05} fill={i % 2 ? "#fff" : "#CC0001"} />);

const FLAGS: Record<string, ReactNode> = {
  // English → United Kingdom
  en: (
    <>
      <rect width="32" height="24" fill="#012169" />
      <path d="M0 0 32 24M32 0 0 24" stroke="#fff" strokeWidth="4.8" />
      <path d="M0 0 32 24M32 0 0 24" stroke="#C8102E" strokeWidth="1.6" />
      <path d="M16 0v24M0 12h32" stroke="#fff" strokeWidth="8" />
      <path d="M16 0v24M0 12h32" stroke="#C8102E" strokeWidth="4.8" />
    </>
  ),
  // Tetun → Timor-Leste
  tet: (
    <>
      <rect width="32" height="24" fill="#DC241F" />
      <polygon points="0,0 16,12 0,24" fill="#FFC72C" />
      <polygon points="0,0 10.67,12 0,24" fill="#000" />
      <polygon points={star(4.4, 12, 3.6, 1.45, 5, 180)} fill="#fff" />
    </>
  ),
  // Português → Portugal
  pt: (
    <>
      <rect width="12.8" height="24" fill="#006600" />
      <rect x="12.8" width="19.2" height="24" fill="#FF0000" />
      <circle cx="12.8" cy="12" r="4.6" fill="#FFE000" />
      <path d="M10.4 9.6h4.8v3.4c0 1.6-1.2 2.7-2.4 3.1-1.2-.4-2.4-1.5-2.4-3.1z" fill="#DA291C" />
      <path d="M11.6 10.8h2.4v2.2c0 .8-.6 1.4-1.2 1.6-.6-.2-1.2-.8-1.2-1.6z" fill="#fff" />
    </>
  ),
  // Bahasa Indonesia → Indonesia
  id: (
    <>
      <rect width="32" height="12" fill="#E70011" />
      <rect y="12" width="32" height="12" fill="#fff" />
    </>
  ),
  // Bahasa Melayu → Malaysia
  ms: (
    <>
      {MY_STRIPES}
      <rect width="16" height={(24 / 14) * 8} fill="#010066" />
      <circle cx="6.4" cy="6.86" r="4.2" fill="#FC0" />
      <circle cx="7.7" cy="6.86" r="3.4" fill="#010066" />
      <polygon points={star(11.4, 6.86, 3.9, 1.8, 14)} fill="#FC0" />
    </>
  ),
  // Filipino → Philippines
  tl: (
    <>
      <rect width="32" height="12" fill="#0038A8" />
      <rect y="12" width="32" height="12" fill="#CE1126" />
      <polygon points="0,0 20.8,12 0,24" fill="#fff" />
      <circle cx="6.9" cy="12" r="2.3" fill="#FCD116" />
      {PH_RAYS.map((r, i) => (
        <line key={i} {...r} stroke="#FCD116" strokeWidth="0.8" strokeLinecap="round" />
      ))}
      <polygon points={star(2.4, 3.6, 1.8, 0.75)} fill="#FCD116" />
      <polygon points={star(2.4, 20.4, 1.8, 0.75)} fill="#FCD116" />
      <polygon points={star(17.4, 12, 1.8, 0.75)} fill="#FCD116" />
    </>
  ),
  // Tiếng Việt → Vietnam
  vi: (
    <>
      <rect width="32" height="24" fill="#DA251D" />
      <polygon points={star(16, 12.8, 7.2, 2.8)} fill="#FF0" />
    </>
  ),
  // ภาษาไทย → Thailand
  th: <>{stripes(["#A51931", "#fff", "#2D2A4A", "#fff", "#A51931"], [4, 4, 8, 4, 4])}</>,
  // မြန်မာ → Myanmar
  my: (
    <>
      {stripes(["#FECB00", "#34B233", "#EA2839"], [8, 8, 8])}
      <polygon points={star(16, 12.6, 7.4, 2.85)} fill="#fff" />
    </>
  ),
  // ខ្មែរ → Cambodia (Angkor Wat reduced to its five towers)
  km: (
    <>
      {stripes(["#032EA1", "#E00025", "#032EA1"], [6, 12, 6])}
      <g fill="#fff">
        <rect x="9" y="15.6" width="14" height="2" />
        <path d="M14.3 15.6V9.6L16 5.9l1.7 3.7v6z" />
        <path d="M11 15.6v-4.2l1.1-2.4 1.1 2.4v4.2zM18.8 15.6v-4.2l1.1-2.4 1.1 2.4v4.2z" />
        <path d="M9 15.6v-2.6l.8-1.6.8 1.6v2.6zM21.4 15.6v-2.6l.8-1.6.8 1.6v2.6z" />
      </g>
    </>
  ),
  // ພາສາລາວ → Laos
  lo: (
    <>
      {stripes(["#CE1126", "#002868", "#CE1126"], [6, 12, 6])}
      <circle cx="16" cy="12" r="4.8" fill="#fff" />
    </>
  ),
};

export function Flag({ code, className = "" }: { code: string; className?: string }) {
  const body = FLAGS[code];
  if (!body) return null;
  return (
    <svg viewBox="0 0 32 24" aria-hidden focusable="false" className={`h-5 w-[27px] shrink-0 overflow-hidden rounded-[3px] ring-1 ring-black/15 ${className}`}>
      {body}
    </svg>
  );
}
