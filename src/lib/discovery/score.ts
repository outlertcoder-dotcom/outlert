/*
 * "For you" ranking (pure; unit-tested). Scores live deals against a member's
 * signals and explains each pick in one short phrase. Weights come from the
 * `ranking.weights` setting; the scorer normalises every feature to 0..1.
 */

export type RankingWeights = { interest: number; follow: number; fresh: number; engagement: number; geo: number; discount: number };

export type Candidate = {
  id: string;
  channelId: string;
  channelName: string;
  categoryId: string;
  categoryName: string;
  parentCategoryId: string | null;
  parentCategoryName: string | null;
  publishedAt: Date;
  trendingScore: number;
  discountPercent: number | null;
  distanceMiles: number | null; // null = online / unknown
};

export type Signals = {
  interests: Map<string, number>; // categoryId → 0..1
  follows: Set<string>; // channelIds
  exclude: Set<string>; // dealIds already seen or saved
  radiusMiles: number;
};

export type Reason =
  | { kind: "follow"; label: string }
  | { kind: "interest"; label: string }
  | { kind: "near"; label: string }
  | { kind: "trending"; label: string }
  | { kind: "discount"; label: string }
  | { kind: "new"; label: string }
  | { kind: "explore"; label: string };

export type Scored = { id: string; channelId: string; score: number; reason: Reason; explore?: boolean };

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/** Interest in a deal = the stronger of its category and its parent category (parent counts 70%). */
export function interestFor(c: Candidate, interests: Map<string, number>): { value: number; label: string | null } {
  const own = interests.get(c.categoryId) ?? 0;
  const parent = c.parentCategoryId ? (interests.get(c.parentCategoryId) ?? 0) * 0.7 : 0;
  if (own === 0 && parent === 0) return { value: 0, label: null };
  return own >= parent ? { value: own, label: c.categoryName } : { value: parent, label: c.parentCategoryName };
}

export function scoreCandidate(c: Candidate, s: Signals, w: RankingWeights, maxTrending: number, now = new Date()): Scored {
  const ageH = Math.max(0, (now.getTime() - c.publishedAt.getTime()) / 3_600_000);
  const fresh = Math.exp(-ageH / 72); // ~3-day half-life-ish decay
  const engagement = maxTrending > 0 ? clamp01(c.trendingScore / maxTrending) : 0;
  const geo = c.distanceMiles === null ? 0.35 : clamp01(1 - c.distanceMiles / Math.max(1, s.radiusMiles));
  const discount = clamp01((c.discountPercent ?? 0) / 70);
  const follow = s.follows.has(c.channelId) ? 1 : 0;
  const interest = interestFor(c, s.interests);

  const parts = {
    follow: w.follow * follow,
    interest: w.interest * interest.value,
    geo: w.geo * geo,
    engagement: w.engagement * engagement,
    discount: w.discount * discount,
    fresh: w.fresh * fresh,
  };
  const score = Object.values(parts).reduce((a, b) => a + b, 0);

  // The explanation is the strongest *personal* reason, else the strongest general one.
  let reason: Reason;
  if (follow) reason = { kind: "follow", label: `From ${c.channelName}, which you follow` };
  else if (interest.value >= 0.35 && interest.label) reason = { kind: "interest", label: `Because you like ${interest.label}` };
  else if (c.distanceMiles !== null && c.distanceMiles <= Math.min(10, s.radiusMiles)) reason = { kind: "near", label: "Close to you" };
  else if (engagement >= 0.6) reason = { kind: "trending", label: "Popular right now" };
  else if (discount >= 0.7) reason = { kind: "discount", label: "Big discount" };
  else reason = { kind: "new", label: ageH < 24 ? "Just posted" : "New this week" };
  return { id: c.id, channelId: c.channelId, score, reason };
}

/** Small deterministic PRNG so a member's page doesn't reshuffle on every refresh within the day. */
export function seeded(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Rank candidates: score, cap deals per channel, then mix in a share of
 * "explore" picks from categories the member hasn't shown interest in, so the
 * feed doesn't become a bubble.
 */
export function rank(
  candidates: Candidate[],
  s: Signals,
  w: RankingWeights,
  opts: { limit: number; perChannel: number; explorationShare: number; seed: string; now?: Date },
): Scored[] {
  const pool = candidates.filter((c) => !s.exclude.has(c.id));
  const maxTrending = Math.max(0, ...pool.map((c) => c.trendingScore));
  const scored = pool.map((c) => scoreCandidate(c, s, w, maxTrending, opts.now)).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));

  const known = (c: Candidate) => interestFor(c, s.interests).value > 0 || s.follows.has(c.channelId);
  const byId = new Map(pool.map((c) => [c.id, c]));
  const rnd = seeded(opts.seed);
  const exploreSlots = s.interests.size || s.follows.size ? Math.round(opts.limit * opts.explorationShare) : 0;
  const explorePool = scored.filter((x) => !known(byId.get(x.id)!));
  const picksExplore: Scored[] = [];
  const shuffled = [...explorePool].sort(() => rnd() - 0.5).slice(0, exploreSlots * 3).sort((a, b) => b.score - a.score);
  for (const x of shuffled) {
    if (picksExplore.length >= exploreSlots) break;
    picksExplore.push({ ...x, explore: true, reason: { kind: "explore", label: `Something different: ${byId.get(x.id)!.categoryName}` } });
  }
  const exploreIds = new Set(picksExplore.map((x) => x.id));

  const perChannel = new Map<string, number>();
  const out: Scored[] = [];
  const take = (x: Scored) => {
    const n = perChannel.get(x.channelId) ?? 0;
    if (n >= opts.perChannel) return false;
    perChannel.set(x.channelId, n + 1);
    out.push(x);
    return true;
  };
  const main = scored.filter((x) => !exploreIds.has(x.id));
  // Interleave: one explore pick after every few main picks.
  const every = exploreSlots ? Math.max(3, Math.floor(opts.limit / exploreSlots)) : Infinity;
  let mi = 0;
  let ei = 0;
  while (out.length < opts.limit && (mi < main.length || ei < picksExplore.length)) {
    if (ei < picksExplore.length && out.length > 0 && (out.length + 1) % every === 0) {
      take(picksExplore[ei++]!);
      continue;
    }
    if (mi < main.length) take(main[mi++]!);
    else take(picksExplore[ei++]!);
  }
  return out;
}

/**
 * Inferred interest per category from recent behaviour. Saves count more than
 * clicks, clicks more than views; older activity fades (14-day half-life).
 * Returns weights normalised so the strongest category is 1.
 */
export function inferInterests(events: { categoryId: string; parentCategoryId: string | null; kind: "view" | "click" | "save"; at: Date }[], now = new Date()) {
  const W = { view: 1, click: 2, save: 3 } as const;
  const totals = new Map<string, number>();
  for (const e of events) {
    const ageDays = Math.max(0, (now.getTime() - e.at.getTime()) / 86_400_000);
    const v = W[e.kind] * Math.pow(0.5, ageDays / 14);
    totals.set(e.categoryId, (totals.get(e.categoryId) ?? 0) + v);
    if (e.parentCategoryId) totals.set(e.parentCategoryId, (totals.get(e.parentCategoryId) ?? 0) + v * 0.5);
  }
  const max = Math.max(0, ...totals.values());
  const out = new Map<string, number>();
  if (max <= 0) return out;
  // Ignore faint signals (one old view) so a single click doesn't define the feed.
  for (const [k, v] of totals) if (v >= 1.5) out.set(k, Math.round((v / max) * 1000) / 1000);
  return out;
}
