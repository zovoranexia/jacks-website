import { describe, expect, it } from "vitest";
import { assetUrl, dili, first } from "./format";
import { parseBlocks, parseInline, safeHref } from "./cms-markdown";
import { safeNext } from "./safe-next";

describe("safeNext (post-login redirect)", () => {
  it("accepts same-site paths", () => {
    expect(safeNext("/checkout")).toBe("/checkout");
    expect(safeNext("/order/JCK-20261203-ABCD?placed=1")).toBe("/order/JCK-20261203-ABCD?placed=1");
  });
  it.each([["//evil.com"], ["https://evil.com"], [String.raw`/\evil.com`], ["javascript:alert(1)"], ["/ok\nSet-Cookie: x=1"], [""], [null], [undefined]])(
    "rejects %j and falls back", (v) => expect(safeNext(v as string | null)).toBe("/account"),
  );
});

describe("assetUrl", () => {
  it("serves API-hosted files same-origin through the proxy, leaves CDN urls alone", () => {
    expect(assetUrl("http://localhost:4100/api/v1/files/public/products/a.png")).toBe("/api/v1/files/public/products/a.png");
    expect(assetUrl("https://cdn.example.com/a.png")).toBe("https://cdn.example.com/a.png");
    expect(assetUrl("/demo/men-1.svg")).toBe("/demo/men-1.svg");
    expect(assetUrl(null)).toBeNull();
  });
});

describe("Dili dates", () => {
  it("formats in Asia/Dili regardless of the machine's zone", () => {
    // 2026-12-02T15:30Z is 00:30 on the 3rd in Dili
    expect(dili("2026-12-02T15:30:00Z", "en", { hour: "2-digit", minute: "2-digit", hour12: false, day: "2-digit", month: "short", year: "numeric" })).toMatch(/Dec 03, 2026.*00:30/);
  });
  it("falls back to English for locales an ICU build doesn't know", () => {
    expect(() => dili("2026-12-02T15:30:00Z", "tet")).not.toThrow();
  });
});

describe("first()", () => {
  it("normalises search params", () => {
    expect(first(["a", "b"])).toBe("a");
    expect(first("a")).toBe("a");
    expect(first(undefined)).toBeUndefined();
  });
});

describe("CMS body format (safe markdown subset)", () => {
  it("parses headings, paragraphs, bullet lists and tables", () => {
    const blocks = parseBlocks("Intro line\nsecond line\n\n## Section\n\n- one\n- two **bold**\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |");
    expect(blocks.map((b) => b.kind)).toEqual(["p", "h2", "ul", "table"]);
    expect(blocks[0]).toMatchObject({ kind: "p", inline: [{ kind: "text", text: "Intro line\nsecond line" }] });
    expect(blocks[2]).toMatchObject({ kind: "ul" });
    const table = blocks[3] as Extract<(typeof blocks)[number], { kind: "table" }>;
    expect(table.head).toHaveLength(2);
    expect(table.rows).toHaveLength(2); // the --- separator row is not data
  });
  it("keeps plain-text bodies working (single newlines preserved, no markup needed)", () => {
    expect(parseBlocks("Line one\nLine two")).toEqual([{ kind: "p", inline: [{ kind: "text", text: "Line one\nLine two" }] }]);
    expect(parseBlocks("")).toEqual([]);
  });
  it("only lets safe link targets through — never javascript:, data: or protocol-relative", () => {
    expect(safeHref("/store-locator")).toBe("/store-locator");
    expect(safeHref("https://example.com/a")).toBe("https://example.com/a");
    expect(safeHref("mailto:online@jackstl.com")).toBe("mailto:online@jackstl.com");
    expect(safeHref("tel:+67078604659")).toBe("tel:+67078604659");
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "//evil.com", "http://insecure.com", String.raw`/\evil.com`, "vbscript:x", ""]) expect(safeHref(bad)).toBeNull();
    // an unsafe link degrades to its text, it is never rendered as a link
    expect(parseInline("[click](javascript:alert(1))").some((i) => i.kind === "link")).toBe(false);
    expect(parseInline("[click](data:text/html,x)")).toEqual([{ kind: "text", text: "click" }]);
    expect(parseInline("see [terms](/page/terms) or **now**")).toEqual([
      { kind: "text", text: "see " }, { kind: "link", text: "terms", href: "/page/terms" }, { kind: "text", text: " or " }, { kind: "bold", text: "now" },
    ]);
  });
  it("never treats HTML as markup", () => {
    const [p] = parseBlocks('<script>alert(1)</script> <img src=x onerror=alert(1)>');
    expect(p).toEqual({ kind: "p", inline: [{ kind: "text", text: '<script>alert(1)</script> <img src=x onerror=alert(1)>' }] });
  });
});
