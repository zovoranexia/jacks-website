#!/usr/bin/env node
/**
 * Validates translation files against English.
 *   node scripts/check-messages.mjs [locale ...]       (default: every locale file present)
 * Checks, for both UI messages (src/messages) and demo-seed content (packages/database/prisma/seed-data/i18n):
 *   valid JSON · identical key set · identical {placeholders} · ICU plural structure kept · no empty values.
 * Exit code 1 on any error. "Same as English" is reported as a warning only (brand names are legitimately identical).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const roots = [
  { name: "messages", dir: path.resolve(here, "../src/messages") },
  { name: "seed-data", dir: path.resolve(here, "../../../packages/database/prisma/seed-data/i18n") },
];
const ALL = ["en", "tet", "pt", "id", "ms", "tl", "vi", "th", "my", "km", "lo"];

function flatten(o, prefix = "", out = {}) {
  if (typeof o === "string") out[prefix] = o;
  else if (Array.isArray(o)) o.forEach((v, i) => flatten(v, `${prefix}[${i}]`, out));
  else if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) flatten(v, prefix ? `${prefix}.${k}` : k, out);
  return out;
}
const args = (s) => [...new Set([...s.matchAll(/\{\s*([A-Za-z_]\w*)\s*(?:,|\})/g)].map((m) => m[1]))].sort();
const hasPlural = (s) => /\{\s*\w+\s*,\s*plural\s*,/.test(s);

let errors = 0;
let warnings = 0;
const wanted = process.argv.slice(2).length ? process.argv.slice(2) : null;

for (const { name, dir } of roots) {
  const enPath = path.join(dir, "en.json");
  if (!fs.existsSync(enPath)) continue;
  const en = flatten(JSON.parse(fs.readFileSync(enPath, "utf8")));
  const locales = (wanted ?? ALL).filter((l) => l !== "en" && fs.existsSync(path.join(dir, `${l}.json`)));
  const missingFiles = (wanted ?? ALL).filter((l) => l !== "en" && !fs.existsSync(path.join(dir, `${l}.json`)));
  for (const l of missingFiles) { console.log(`✗ [${name}] ${l}.json is missing`); errors++; }

  for (const l of locales) {
    let tr;
    try { tr = flatten(JSON.parse(fs.readFileSync(path.join(dir, `${l}.json`), "utf8"))); }
    catch (e) { console.log(`✗ [${name}] ${l}: invalid JSON — ${e.message}`); errors++; continue; }
    const problems = [];
    for (const k of Object.keys(en)) {
      if (!(k in tr)) { problems.push(`missing key ${k}`); continue; }
      const v = tr[k];
      if (!v.trim()) problems.push(`empty value ${k}`);
      if (JSON.stringify(args(en[k])) !== JSON.stringify(args(v))) problems.push(`placeholder mismatch ${k}: en ${JSON.stringify(args(en[k]))} vs ${l} ${JSON.stringify(args(v))}`);
      if (hasPlural(en[k]) && !(hasPlural(v) && /other\s*\{/.test(v))) problems.push(`plural structure lost ${k}`);
      if (/<[a-z]/i.test(v) !== /<[a-z]/i.test(en[k])) problems.push(`markup mismatch ${k}`);
      if (v === en[k] && /[A-Za-z]{4,}/.test(en[k]) && !/^(Jack's|Mosan|T-Pay|SWIFT)/.test(en[k])) warnings++;
    }
    for (const k of Object.keys(tr)) if (!(k in en)) problems.push(`extra key ${k}`);
    if (problems.length) { errors += problems.length; console.log(`✗ [${name}] ${l}: ${problems.length} problem(s)\n   - ${problems.slice(0, 25).join("\n   - ")}`); }
    else console.log(`✓ [${name}] ${l}: ${Object.keys(tr).length} strings OK`);
  }
}
if (warnings) console.log(`(${warnings} strings are identical to English — expected for brand names, suspicious otherwise)`);
process.exit(errors ? 1 : 0);
