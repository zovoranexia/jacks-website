#!/usr/bin/env node
/**
 * Generates the placeholder illustrations used by the DEMO catalogue seed
 * (public/demo/*.svg): 3 hero banners + 3 colourways for each of the 6 categories.
 * They exist so the storefront looks complete before real photography is uploaded in the Backoffice.
 *   node scripts/gen-demo-art.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public/demo");
fs.mkdirSync(out, { recursive: true });

const INK = "#111111";
const shade = (hex, amt) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v + amt * (amt < 0 ? v : 255 - v))));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, "0")).join("")}`;
};

// Each drawer paints into a 600x600 box.
const draw = {
  men: (c) => `
    <path d="M200 140 L260 110 Q300 150 340 110 L400 140 L470 215 L420 265 L390 238 L390 480 L210 480 L210 238 L180 265 L130 215 Z" fill="${c}"/>
    <path d="M260 110 Q300 165 340 110 L318 104 L300 130 L282 104 Z" fill="${shade(c, 0.35)}"/>
    <path d="M300 130 V480" stroke="${shade(c, -0.25)}" stroke-width="3"/>
    ${[190, 250, 310, 370, 430].map((y) => `<circle cx="311" cy="${y}" r="5" fill="${shade(c, 0.6)}"/>`).join("")}
    <rect x="330" y="215" width="44" height="46" rx="4" fill="none" stroke="${shade(c, -0.25)}" stroke-width="3"/>`,
  women: (c) => `
    <path d="M262 112 H338 L346 205 Q360 330 424 486 H176 Q240 330 254 205 Z" fill="${c}"/>
    <path d="M262 112 Q300 150 338 112" fill="none" stroke="${shade(c, 0.5)}" stroke-width="5"/>
    <rect x="248" y="200" width="104" height="16" rx="8" fill="${INK}"/>
    <path d="M300 216 Q250 380 190 480 M300 216 Q350 380 410 480" stroke="${shade(c, -0.22)}" stroke-width="3" fill="none"/>
    <path d="M262 112 L252 70 M338 112 L348 70" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`,
  kids: (c) => `
    <g transform="translate(60 70) scale(.8)"><path d="M200 140 L260 110 Q300 150 340 110 L400 140 L470 215 L420 265 L390 238 L390 480 L210 480 L210 238 L180 265 L130 215 Z" fill="${c}"/>
    <path d="M260 110 Q300 165 340 110" fill="none" stroke="${shade(c, 0.5)}" stroke-width="8"/></g>
    <polygon points="300,300 311,328 341,330 318,350 326,379 300,362 274,379 282,350 259,330 289,328" fill="#FFD84D"/>
    <path d="M240 452 H360 L372 526 H336 L300 480 L264 526 H228 Z" fill="${INK}" opacity=".85"/>`,
  fragrances: (c) => `
    <rect x="232" y="238" width="136" height="214" rx="26" fill="${shade(c, 0.45)}" stroke="${c}" stroke-width="6"/>
    <rect x="246" y="330" width="108" height="108" rx="16" fill="${c}" opacity=".85"/>
    <rect x="284" y="196" width="32" height="44" fill="${INK}"/>
    <rect x="262" y="150" width="76" height="52" rx="10" fill="${INK}"/>
    <rect x="258" y="262" width="84" height="46" rx="6" fill="#fff" opacity=".9"/>
    <text x="300" y="292" text-anchor="middle" font-family="Georgia,serif" font-size="22" font-style="italic" fill="${INK}">jack's</text>`,
  watches: (c) => `
    <rect x="262" y="70" width="76" height="170" rx="18" fill="${INK}"/>
    <rect x="262" y="360" width="76" height="170" rx="18" fill="${INK}"/>
    <circle cx="300" cy="300" r="112" fill="${c}"/>
    <circle cx="300" cy="300" r="94" fill="#fff"/>
    ${Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6; return `<line x1="${300 + 80 * Math.sin(a)}" y1="${300 - 80 * Math.cos(a)}" x2="${300 + 88 * Math.sin(a)}" y2="${300 - 88 * Math.cos(a)}" stroke="${INK}" stroke-width="${i % 3 === 0 ? 5 : 2.5}"/>`; }).join("")}
    <line x1="300" y1="300" x2="300" y2="236" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>
    <line x1="300" y1="300" x2="348" y2="318" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>
    <circle cx="300" cy="300" r="7" fill="${c}"/><rect x="408" y="288" width="14" height="24" rx="4" fill="${c}"/>`,
  "home-living": (c) => `
    <path d="M300 250 C260 270 232 330 244 420 C250 462 350 462 356 420 C368 330 340 270 300 250 Z" fill="${c}"/>
    <rect x="272" y="206" width="56" height="48" rx="10" fill="${shade(c, -0.18)}"/>
    <path d="M300 206 C300 150 270 110 232 92 M300 206 C310 140 350 100 392 88 M300 206 C296 160 300 130 304 78" stroke="#4E7A00" stroke-width="5" fill="none" stroke-linecap="round"/>
    <ellipse cx="232" cy="92" rx="26" ry="12" transform="rotate(-30 232 92)" fill="#9AC92B"/><ellipse cx="392" cy="88" rx="26" ry="12" transform="rotate(30 392 88)" fill="#86B322"/><ellipse cx="304" cy="78" rx="12" ry="26" fill="#9AC92B"/>
    <rect x="388" y="396" width="140" height="110" rx="18" transform="rotate(-8 458 451)" fill="${shade(c, 0.4)}" stroke="${c}" stroke-width="4"/>`,
  bags: (c) => `
    ${[["#9AC92B", 130, 250, 190, 250], [INK, 280, 200, 180, 300], ["#F4E9D3", 430, 270, 170, 230]]
      .map(([f, x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${f}"/><path d="M${x + w * 0.3} ${y} V${y - 50} Q${x + w * 0.5} ${y - 90} ${x + w * 0.7} ${y - 50} V${y}" fill="none" stroke="${f === INK ? "#444" : shade(f, -0.3)}" stroke-width="8" stroke-linecap="round"/>`).join("")}
    <text x="215" y="400" text-anchor="middle" font-family="Georgia,serif" font-size="40" font-style="italic" fill="#fff">jack's</text>`,
};

const svg = (w, h, bg, inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-hidden="true">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${bg[0]}"/><stop offset="1" stop-color="${bg[1]}"/></linearGradient></defs>
  <rect width="${w}" height="${h}" fill="url(#g)"/>${inner}</svg>\n`;

const COLORWAYS = {
  men: [["#3E5C3A", ["#EEF2EA", "#D9E3D0"]], ["#1F2A44", ["#E8ECF3", "#CBD5E6"]], ["#B9A27C", ["#F6F1E7", "#E6DAC3"]]],
  women: [["#C76B8A", ["#FBEDF1", "#F2CFDA"]], ["#2F5D50", ["#E9F2EF", "#C9E0D8"]], ["#D9A441", ["#FBF3E0", "#F0DDA8"]]],
  kids: [["#F08A4B", ["#FFF1E6", "#FFD9BC"]], ["#4FA3D1", ["#E8F4FB", "#C5E3F4"]], ["#9AC92B", ["#F1F7DF", "#DCEBB0"]]],
  fragrances: [["#9AC92B", ["#F1F7DF", "#DCEBB0"]], ["#B58BD9", ["#F3EBFA", "#DFCDF0"]], ["#E8B04B", ["#FBF1DC", "#F2DAA0"]]],
  watches: [["#C9A227", ["#F7F1DD", "#EADBA0"]], ["#B8BCC2", ["#EEF0F2", "#D5D9DE"]], ["#8A5A3C", ["#F3E9E2", "#E0CBBB"]]],
  "home-living": [["#5E8FA8", ["#EAF2F6", "#CFE3EC"]], ["#C76B4A", ["#FBEDE7", "#F3CDBE"]], ["#7A9A5A", ["#EFF4E9", "#D7E5C8"]]],
};

for (const [slug, ways] of Object.entries(COLORWAYS))
  ways.forEach(([color, bg], i) => {
    fs.writeFileSync(path.join(out, `${slug}-${i + 1}.svg`), svg(600, 600, bg, `<ellipse cx="300" cy="540" rx="150" ry="16" fill="#000" opacity=".08"/>${draw[slug](color)}`));
  });

const place = (inner, x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})">${inner}</g>`;
const HERO_BG = ["#F1F7DF", "#CFE59A"];
const circle = `<circle cx="640" cy="260" r="230" fill="#9AC92B" opacity=".30"/><circle cx="130" cy="430" r="90" fill="#fff" opacity=".5"/>`;
fs.writeFileSync(path.join(out, "hero-1.svg"), svg(900, 520, HERO_BG, circle + place(draw.bags("#9AC92B"), 140, 20, 0.95) ));
fs.writeFileSync(path.join(out, "hero-2.svg"), svg(900, 520, ["#EEF2F5", "#D5DEE8"], circle + place(draw.women("#C76B8A"), 40, 40, 0.8) + place(draw.men("#1F2A44"), 290, 10, 0.9) + place(draw.kids("#F08A4B"), 560, 70, 0.75)));
fs.writeFileSync(path.join(out, "hero-3.svg"), svg(900, 520, ["#F7F1DD", "#EADBA0"], circle + place(draw.fragrances("#9AC92B"), 40, 40, 0.85) + place(draw.watches("#C9A227"), 300, 20, 0.9) + place(draw["home-living"]("#5E8FA8"), 560, 50, 0.8)));
console.log(`wrote ${fs.readdirSync(out).filter((f) => f.endsWith(".svg")).length} SVGs to ${out}`);
