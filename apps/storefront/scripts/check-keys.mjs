#!/usr/bin/env node
/**
 * Static check: every literal translation key used in the source exists in en.json.
 *   node scripts/check-keys.mjs
 * Understands:  const t = useTranslations("ns")  /  await getTranslations("ns")  /  getTranslations({ locale, namespace: "ns" })
 * and calls:    t("key") · t.has("key") · t.rich("key") · t.raw("key")   (template-literal keys are skipped).
 * Each top-level function is scanned on its own because every function declares its own `t`.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src");
const en = JSON.parse(fs.readFileSync(path.join(root, "messages/en.json"), "utf8"));
const has = (key) => key.split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), en) !== undefined;

const files = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.tsx?$/.test(e.name)) files.push(p);
  }
})(root);

const BLOCK_SPLIT = /\n(?=(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s)/;
const DECL = /const\s+(\w+)\s*=\s*(?:await\s+)?(?:useTranslations|getTranslations)\(\s*(?:"([^"]*)"|\{[^}]*namespace:\s*"([^"]*)"[^}]*\})?\s*\)/g;

let missing = 0;
const used = new Set();
for (const f of files) {
  for (const src of fs.readFileSync(f, "utf8").split(BLOCK_SPLIT)) {
    const vars = new Map();
    for (const m of src.matchAll(DECL)) vars.set(m[1], m[2] ?? m[3] ?? "");
    for (const [v, ns] of vars) {
      const call = new RegExp("\\b" + v + "(?:\\.(?:has|rich|raw))?\\(\\s*\"([^\"$]+)\"", "g");
      for (const m of src.matchAll(call)) {
        const key = ns ? `${ns}.${m[1]}` : m[1];
        used.add(key);
        if (!has(key)) {
          missing++;
          console.log(`✗ ${path.relative(root, f)}: missing key "${key}"`);
        }
      }
    }
  }
}
console.log(missing ? `\n${missing} missing key(s)` : `✓ all ${used.size} literal translation keys used in code exist in en.json`);
process.exit(missing ? 1 : 0);
