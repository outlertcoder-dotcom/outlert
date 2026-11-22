import { describe, expect, it } from "vitest";
import { change, csvCell, eachDay, parseRange, previousRange, rate, toCsv } from "@/lib/analytics/range";

const NOW = new Date("2026-11-21T15:00:00Z");

describe("analytics ranges", () => {
  it("defaults to 28 days ending today and ignores unknown presets", () => {
    expect(parseRange({}, NOW)).toEqual({ from: "2026-10-25", to: "2026-11-21", days: 28, preset: "28d" });
    expect(parseRange({ range: "999d" }, NOW).preset).toBe("28d");
    expect(parseRange({ range: "7d" }, NOW)).toMatchObject({ from: "2026-11-15", days: 7 });
  });

  it("normalises custom ranges: swaps, clamps to today, caps length", () => {
    expect(parseRange({ range: "custom", from: "2026-11-10", to: "2026-11-01" }, NOW)).toMatchObject({
      from: "2026-11-01",
      to: "2026-11-10",
      days: 10,
    });
    expect(parseRange({ range: "custom", from: "2026-11-20", to: "2027-01-01" }, NOW)).toMatchObject({
      to: "2026-11-21",
      days: 2,
    });
    const long = parseRange({ range: "custom", from: "2020-01-01", to: "2026-11-21" }, NOW);
    expect(long.days).toBe(400);
    expect(eachDay(long.from, long.to)).toHaveLength(400);
    expect(parseRange({ range: "custom", from: "not-a-date", to: "2026-11-01" }, NOW).preset).toBe("28d");
  });

  it("previous range is the same length, immediately before", () => {
    const r = parseRange({ range: "7d" }, NOW);
    expect(previousRange(r)).toEqual({ from: "2026-11-08", to: "2026-11-14" });
    expect(eachDay("2026-02-27", "2026-03-01")).toEqual(["2026-02-27", "2026-02-28", "2026-03-01"]);
  });

  it("change and rate never divide by zero", () => {
    expect(change(15, 10)).toBeCloseTo(50);
    expect(change(5, 0)).toBeNull();
    expect(rate(1, 0)).toBeNull();
    expect(rate(1, 4)).toBe(25);
  });
});

describe("CSV export", () => {
  it("quotes and neutralises spreadsheet formulas", () => {
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell("+1")).toContain("'+1");
    expect(csvCell("@sum")).toContain("'@sum");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell(42)).toBe("42");
    expect(csvCell(null)).toBe("");
    const csv = toCsv(["a", "b"], [[1, "x\ny"]]);
    expect(csv.split("\r\n")[0]).toBe("a,b");
  });
});
