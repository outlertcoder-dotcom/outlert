import { describe, expect, it } from "vitest";
import { decryptWith, deriveKey, encryptWith } from "@/lib/crypto-core";
import { inferInterests, rank, scoreCandidate, type Candidate, type RankingWeights } from "@/lib/discovery/score";

const NOW = new Date("2026-11-22T12:00:00Z");
const W: RankingWeights = { interest: 0.3, follow: 0.2, fresh: 0.15, engagement: 0.15, geo: 0.1, discount: 0.1 };
const cand = (o: Partial<Candidate> & { id: string }): Candidate => ({
  channelId: "c1",
  channelName: "Shop",
  categoryId: "cat-bikes",
  categoryName: "Cycling",
  parentCategoryId: "cat-sports",
  parentCategoryName: "Sports & Outdoors",
  publishedAt: new Date(NOW.getTime() - 24 * 3_600_000),
  trendingScore: 1,
  discountPercent: 20,
  distanceMiles: 5,
  ...o,
});
const none = {
  interests: new Map<string, number>(),
  follows: new Set<string>(),
  exclude: new Set<string>(),
  radiusMiles: 50,
};

describe("for-you scoring", () => {
  it("explains picks with the strongest personal reason first", () => {
    expect(scoreCandidate(cand({ id: "a" }), { ...none, follows: new Set(["c1"]) }, W, 1, NOW).reason.kind).toBe(
      "follow",
    );
    expect(
      scoreCandidate(cand({ id: "a" }), { ...none, interests: new Map([["cat-bikes", 1]]) }, W, 1, NOW).reason,
    ).toEqual({ kind: "interest", label: "Because you like Cycling" });
    // Parent-category interest counts, at 70%.
    expect(
      scoreCandidate(cand({ id: "a" }), { ...none, interests: new Map([["cat-sports", 1]]) }, W, 1, NOW).reason.label,
    ).toBe("Because you like Sports & Outdoors");
    expect(scoreCandidate(cand({ id: "a", distanceMiles: 3 }), none, W, 1, NOW).reason.kind).toBe("near");
  });

  it("ranks followed and liked deals above others, caps per channel, and skips excluded deals", () => {
    const list = [
      cand({ id: "liked", categoryId: "cat-bikes" }),
      cand({
        id: "other",
        categoryId: "cat-food",
        categoryName: "Food",
        parentCategoryId: null,
        channelId: "c2",
        distanceMiles: 40,
      }),
      cand({ id: "followed", channelId: "c3", categoryId: "cat-food", categoryName: "Food", parentCategoryId: null }),
      cand({ id: "liked2", channelId: "c1" }),
      cand({ id: "liked3", channelId: "c1" }),
      cand({ id: "seen", channelId: "c4" }),
    ];
    const s = {
      interests: new Map([["cat-bikes", 1]]),
      follows: new Set(["c3"]),
      exclude: new Set(["seen"]),
      radiusMiles: 50,
    };
    const out = rank(list, s, W, { limit: 10, perChannel: 2, explorationShare: 0, seed: "u1", now: NOW });
    const ids = out.map((x) => x.id);
    expect(ids).not.toContain("seen");
    expect(ids.filter((x) => x.startsWith("liked"))).toHaveLength(2);
    expect(ids.indexOf("other")).toBe(ids.length - 1);
  });

  it("mixes in exploration picks from unfamiliar categories and is stable for a given seed", () => {
    const list = Array.from({ length: 30 }, (_, i) =>
      cand({
        id: `d${i}`,
        channelId: `c${i}`,
        categoryId: i % 3 === 0 ? "cat-bikes" : `cat-x${i}`,
        categoryName: i % 3 === 0 ? "Cycling" : `X${i}`,
        parentCategoryId: null,
      }),
    );
    const s = { ...none, interests: new Map([["cat-bikes", 1]]) };
    const a = rank(list, s, W, { limit: 20, perChannel: 2, explorationShare: 0.15, seed: "u1:2026-11-22", now: NOW });
    const b = rank(list, s, W, { limit: 20, perChannel: 2, explorationShare: 0.15, seed: "u1:2026-11-22", now: NOW });
    expect(a.map((x) => x.id)).toEqual(b.map((x) => x.id));
    expect(a.filter((x) => x.explore).length).toBe(3);
    expect(a.find((x) => x.explore)?.reason.label).toMatch(/^Something different/);
  });
});

describe("inferred interests", () => {
  it("weights saves over views, fades old activity and ignores faint signals", () => {
    const at = (d: number) => new Date(NOW.getTime() - d * 86_400_000);
    const m = inferInterests(
      [
        { categoryId: "bikes", parentCategoryId: "sports", kind: "save", at: at(1) },
        { categoryId: "bikes", parentCategoryId: "sports", kind: "view", at: at(2) },
        { categoryId: "food", parentCategoryId: null, kind: "view", at: at(1) },
        { categoryId: "old", parentCategoryId: null, kind: "save", at: at(60) },
      ],
      NOW,
    );
    expect(m.get("bikes")).toBe(1);
    expect(m.get("sports")).toBeGreaterThan(0);
    expect(m.has("food")).toBe(false);
    expect(m.has("old")).toBe(false);
  });
});

describe("field encryption", () => {
  it("round-trips, uses a fresh IV, and rejects tampering", () => {
    const k = deriveKey(undefined, "x".repeat(40));
    const a = encryptWith(k, "EIN 12-3456789");
    expect(a).not.toBe(encryptWith(k, "EIN 12-3456789"));
    expect(decryptWith(k, a)).toBe("EIN 12-3456789");
    const parts = a.split(":");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => decryptWith(k, parts.join(":"))).toThrow();
    expect(() => decryptWith(deriveKey(undefined, "y".repeat(40)), a)).toThrow();
    expect(() => deriveKey(Buffer.alloc(16).toString("base64"), "z")).toThrow(/32 bytes/);
  });
});
