import type { TrustLevel } from "@/generated/prisma/enums";

export type ReviewProgress = { trustLevel: TrustLevel; approvals: number; required: number };

/**
 * What a seller reads next to deals waiting for review: why they wait and what happens next.
 * Mirrors decidePublish() in ./risk.ts — keep the two in step.
 */
export function reviewNote(p: ReviewProgress): { title: string; body: string } {
  const timing = "Reviews usually take less than a day, and we'll notify you when a deal is live or needs changes.";
  if (p.trustLevel === "RESTRICTED") {
    return { title: "Deals from this channel are checked before they go live", body: timing };
  }
  if (p.trustLevel === "NEW" && p.approvals < p.required) {
    const n = p.required;
    return {
      title: `Your first ${n} ${n === 1 ? "deal is" : "deals are"} checked by our team`,
      body: `${Math.min(p.approvals, n)} of ${n} approved so far. ${timing} After that, your deals go live straight away.`,
    };
  }
  return {
    title: "Some deals get a quick check",
    body: `We check a deal before it goes live when something looks unusual, like a very large discount. ${timing}`,
  };
}
