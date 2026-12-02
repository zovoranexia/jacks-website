import { describe, expect, it } from "vitest";
import {
  canTransitionOrder,
  diliBusinessDate,
  diliDateCompact,
  diliDayEnd,
  diliDayStart,
  formatUsd,
  fromCents,
  isMosanNumber,
  isOpenNow,
  isTPayNumber,
  normalizeTlPhone,
  toCents,
} from "./index";

describe("Asia/Dili time", () => {
  it("rolls the business day at 15:00 UTC (00:00 Dili)", () => {
    // 2026-12-01 14:59 UTC = 23:59 Dili on the 1st; 15:00 UTC = 00:00 Dili on the 2nd
    expect(diliDateCompact(new Date("2026-12-01T14:59:59Z"))).toBe("20261201");
    expect(diliDateCompact(new Date("2026-12-01T15:00:00Z"))).toBe("20261202");
  });
  it("businessDate is midnight UTC of the Dili date", () => {
    expect(diliBusinessDate(new Date("2026-12-01T20:00:00Z")).toISOString()).toBe("2026-12-02T00:00:00.000Z");
  });
  it("day range is [start, end) of 24h", () => {
    expect(diliDayStart("2026-12-02").toISOString()).toBe("2026-12-01T15:00:00.000Z");
    expect(diliDayEnd("2026-12-02").toISOString()).toBe("2026-12-02T15:00:00.000Z");
  });
  it("open-now uses Dili wall clock", () => {
    const hours = [{ dayOfWeek: 3, opensAt: "09:00", closesAt: "21:00", isClosed: false }];
    // Wed 2026-12-02 03:00 UTC = 12:00 Dili (Wednesday)
    expect(isOpenNow(new Date("2026-12-02T03:00:00Z"), hours)).toBe(true);
    expect(isOpenNow(new Date("2026-12-02T13:00:00Z"), hours)).toBe(false); // 22:00 Dili
  });
});

describe("money", () => {
  it("formats USD", () => expect(formatUsd("12.5")).toBe("$12.50"));
  it("converts cents without float errors", () => {
    expect(toCents("19.99")).toBe(1999);
    expect(toCents("0.1")).toBe(10);
    expect(fromCents(1999)).toBe("19.99");
    expect(fromCents(5)).toBe("0.05");
    expect(() => toCents("1.234")).toThrow();
  });
});

describe("TL phone", () => {
  it("normalises common formats", () => {
    expect(normalizeTlPhone("+670 7712 3456")).toBe("+67077123456");
    expect(normalizeTlPhone("0067075123456")).toBe("+67075123456");
    expect(normalizeTlPhone("76123456")).toBe("+67076123456");
    expect(normalizeTlPhone("12345")).toBeNull();
  });
  it("routes wallets by prefix", () => {
    expect(isMosanNumber("+67075123456")).toBe(true);
    expect(isMosanNumber("+67077123456")).toBe(false);
    expect(isTPayNumber("+67078123456")).toBe(true);
  });
});

describe("order state machine", () => {
  it("pickup vs delivery branches", () => {
    expect(canTransitionOrder("PACKING", "READY_FOR_PICKUP", "PICKUP")).toBe(true);
    expect(canTransitionOrder("PACKING", "READY_FOR_PICKUP", "DELIVERY")).toBe(false);
    expect(canTransitionOrder("PACKING", "SHIPPED", "DELIVERY")).toBe(true);
    expect(canTransitionOrder("DELIVERED", "CANCELLED", "PICKUP")).toBe(false);
    expect(canTransitionOrder("PENDING", "PACKING", "PICKUP")).toBe(false);
  });
});
