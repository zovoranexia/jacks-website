import { describe, expect, it } from "vitest";
import { D, money, pickTranslation, round2, slugify } from "./helpers";
import { resolveLocale } from "./request-context";
import { sniffMime } from "../storage/storage.service";
import { RewardsService } from "../rewards/rewards.module";

describe("money (Decimal, USD)", () => {
  it("never drifts like floats do", () => {
    expect(0.1 + 0.2).not.toBe(0.3); // the problem…
    expect(D("0.1").add("0.2").toFixed(2)).toBe("0.30"); // …and why we use Decimal
    expect(money("12.5")).toBe("12.50");
    expect(money(null)).toBeNull();
  });
  it("rounds half-up to cents", () => {
    expect(round2(D("2.675")).toFixed(2)).toBe("2.68");
    expect(round2(D("59.80").mul("0.1")).toFixed(2)).toBe("5.98");
  });
});

describe("rewards maths", () => {
  const r = new RewardsService(null as never, null as never);
  it("earns floor(net × rate × tier multiplier)", () => {
    expect(r.computeEarn(D("59.80"), 1)).toBe(59);
    expect(r.computeEarn(D("59.80"), 1, D("1.25"))).toBe(74); // 74.75 → 74
    expect(r.computeEarn(D("0"), 1)).toBe(0);
    expect(r.computeEarn(D("-5"), 1)).toBe(0);
  });
  it("redemption value rounds DOWN, points needed round UP (never over-grants value)", () => {
    expect(r.redeemValue(199, 100).toFixed(2)).toBe("1.99");
    expect(r.redeemValue(1, 100).toFixed(2)).toBe("0.01");
    expect(r.pointsForValue(D("1.005"), 100)).toBe(101);
    expect(r.redeemValue(0, 100).toFixed(2)).toBe("0.00");
  });
});

describe("locale resolution", () => {
  it("prefers ?locale, then x-locale, then Accept-Language; falls back to en", () => {
    expect(resolveLocale("th", "id", "pt")).toBe("th");
    expect(resolveLocale(undefined, "tet", "pt")).toBe("tet");
    expect(resolveLocale(undefined, undefined, "id-ID,id;q=0.9,en;q=0.8")).toBe("id");
    expect(resolveLocale(undefined, undefined, "fil-PH")).toBe("tl");
    expect(resolveLocale(undefined, undefined, "pt-BR")).toBe("pt");
    expect(resolveLocale("zz", undefined, "xx")).toBe("en");
    expect(resolveLocale(undefined, undefined, undefined)).toBe("en");
  });
  it("translation fallback: exact → en → first", () => {
    const t = [{ locale: "en", v: "E" }, { locale: "id", v: "I" }];
    expect(pickTranslation(t, "id")?.v).toBe("I");
    expect(pickTranslation(t, "km")?.v).toBe("E");
    expect(pickTranslation([{ locale: "pt", v: "P" }], "km")?.v).toBe("P");
    expect(pickTranslation([], "km")).toBeUndefined();
  });
});

describe("upload sniffing (never trust client MIME)", () => {
  it("recognises real files by magic bytes and rejects disguised ones", () => {
    expect(sniffMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))?.mime).toBe("image/jpeg");
    expect(sniffMime(Buffer.from("%PDF-1.7 ...", "ascii"))?.ext).toBe("pdf");
    expect(sniffMime(Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP")]))?.mime).toBe("image/webp");
    expect(sniffMime(Buffer.from("<script>alert(1)</script>"))).toBeNull();
    expect(sniffMime(Buffer.from("MZ\x90\x00"))).toBeNull(); // Windows executable
  });
});

describe("slugify", () => {
  it("handles accents and punctuation", () => expect(slugify("Kemeja Pria — Linen (Édition) 2026!")).toBe("kemeja-pria-linen-edition-2026"));
});
