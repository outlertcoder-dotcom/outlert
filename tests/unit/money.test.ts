import { describe, expect, it } from "vitest";
import {
  computeDiscountPercent,
  currencyDigits,
  decimalStringToMinor,
  formatMoney,
  formatPercent,
  isValidCurrency,
  minorToDecimalString,
  parseAmountToMinor,
} from "@/lib/money";

describe("currency metadata", () => {
  it("knows minor-unit digits per currency", () => {
    expect(currencyDigits("USD")).toBe(2);
    expect(currencyDigits("JPY")).toBe(0);
    expect(currencyDigits("KWD")).toBe(3);
  });
  it("validates ISO 4217 codes", () => {
    expect(isValidCurrency("USD")).toBe(true);
    expect(isValidCurrency("EUR")).toBe(true);
    expect(isValidCurrency("usd")).toBe(false);
    expect(isValidCurrency("XXQ")).toBe(false);
  });
});

describe("parseAmountToMinor", () => {
  it.each([
    ["19.99", "USD", 1999n],
    ["1,299.5", "USD", 129950n],
    ["  12 ", "USD", 1200n],
    ["0", "USD", 0n],
    ["1500", "JPY", 1500n],
    ["1.234", "KWD", 1234n],
  ])("parses %s %s", (input, cur, expected) => {
    expect(parseAmountToMinor(input, cur)).toBe(expected);
  });
  it.each([["-1"], ["1.999"], ["1e3"], ["abc"], [""], ["12345678901"]])("rejects %s", (input) => {
    expect(parseAmountToMinor(input, "USD")).toBeNull();
  });
  it("rejects decimals for zero-decimal currencies", () => {
    expect(parseAmountToMinor("10.5", "JPY")).toBeNull();
  });
});

describe("decimal round-trips", () => {
  it("formats minor units as canonical decimal strings", () => {
    expect(minorToDecimalString(129950n, "USD")).toBe("1299.50");
    expect(minorToDecimalString(5n, "USD")).toBe("0.05");
    expect(minorToDecimalString(1500n, "JPY")).toBe("1500");
  });
  it("reads 4-decimal DB values and rounds half-up to the currency", () => {
    expect(decimalStringToMinor("19.9900", "USD")).toBe(1999n);
    expect(decimalStringToMinor("19.9950", "USD")).toBe(2000n);
    expect(decimalStringToMinor("19.9949", "USD")).toBe(1999n);
    expect(decimalStringToMinor("12", "USD")).toBe(1200n);
  });
});

describe("computeDiscountPercent", () => {
  it("computes with integer math and 2-decimal rounding", () => {
    expect(computeDiscountPercent(10000n, 6500n)).toBe("35.00");
    expect(computeDiscountPercent(2999n, 1999n)).toBe("33.34"); // 33.3444… -> 33.34
    expect(computeDiscountPercent(300n, 100n)).toBe("66.67");
    expect(computeDiscountPercent(100n, 100n)).toBe("0.00");
    expect(computeDiscountPercent(100n, 0n)).toBe("100.00");
  });
  it("returns null when not computable", () => {
    expect(computeDiscountPercent(null, 100n)).toBeNull();
    expect(computeDiscountPercent(0n, 0n)).toBeNull();
    expect(computeDiscountPercent(100n, 150n)).toBeNull();
  });
});

describe("display formatting", () => {
  it("formats money by locale and currency", () => {
    expect(formatMoney("1299.5", "USD")).toBe("$1,299.50");
    expect(formatMoney("1500", "JPY")).toBe("¥1,500");
  });
  it("formats percentages", () => {
    expect(formatPercent("35.00")).toBe("35%");
    expect(formatPercent("33.34")).toBe("33.3%");
  });
});
