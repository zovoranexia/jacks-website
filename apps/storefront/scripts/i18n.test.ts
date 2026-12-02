import { execFileSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const run = (script: string) => execFileSync(process.execPath, [path.resolve(__dirname, script)], { encoding: "utf8" });

describe("i18n guards (also run in CI)", () => {
  it("every language has exactly the English keys + placeholders + plural structure", () => {
    expect(() => run("check-messages.mjs")).not.toThrow(); // exits 1 (throws) on any missing key / mismatched {placeholder}
  });
  it("every translation key referenced in the code exists in en.json", () => {
    expect(() => run("check-keys.mjs")).not.toThrow();
  });
});
