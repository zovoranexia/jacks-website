import { describe, expect, it } from "vitest";
import { assetUrl, dili, first } from "./format";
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
