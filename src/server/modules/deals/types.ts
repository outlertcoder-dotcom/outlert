import type { DealType, OfferKind, RedemptionMethod } from "@/generated/prisma/enums";

/** Everything a deal card needs. Plain JSON (safe to pass to Client Components). */
export type DealCard = {
  id: string;
  shortId: string;
  href: string;
  title: string;
  offerKind: OfferKind;
  offerSummary: string | null;
  currency: string;
  originalPrice: string | null;
  dealPrice: string | null;
  discountPercent: number | null;
  redemptionMethod: RedemptionMethod;
  dealType: DealType;
  isOnline: boolean;
  expiresAt: string | null;
  publishedAt: string;
  /** Average of visible reviews (one decimal) and how many; null when there are none. */
  rating: { average: number; count: number } | null;
  image: { url: string; alt: string } | null;
  category: { slug: string; name: string; icon: string | null };
  channel: { handle: string; name: string; verified: boolean; avatarUrl: string | null };
  location: { city: string; region: string | null; countryCode: string } | null;
  coords: { lat: number; lng: number } | null;
  distanceMiles?: number;
  saved?: boolean;
  /** Why this deal was recommended ("Because you like Electronics"), on personalised surfaces only. */
  why?: string;
};

export type DealDetail = DealCard & {
  description: string;
  itemName: string | null;
  terms: string | null;
  couponCode: string | null;
  availability: "AVAILABLE" | "LIMITED" | "SOLD_OUT";
  startsAt: string | null;
  expired: boolean;
  hasContact: boolean;
  hasOutboundLink: boolean;
  address: { line1: string | null; city: string; region: string | null; postalCode: string | null; countryCode: string } | null;
  images: { url: string; alt: string }[];
  categoryParent: { slug: string; name: string } | null;
  channelId: string;
  channelSince: string;
  channelKind: "INDIVIDUAL" | "BUSINESS";
  channelFollowers: number;
  saveCount: number;
};
