import type { Metadata } from "next";
import Link from "next/link";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = {
  title: "Affiliate disclosure",
  description: `How affiliate links work on ${siteConfig.name}.`,
  alternates: { canonical: "/affiliate-disclosure" },
};

export default function AffiliateDisclosurePage() {
  return (
    <>
      <h1>Affiliate disclosure</h1>
      <p>
        Some deals on {siteConfig.name} are posted by people who earn a commission when you buy through their link. These deals are always marked
        <strong> Affiliate link</strong>, and the button that opens them says so.
      </p>
      <h2>What this means for you</h2>
      <ul>
        <li>You pay the same price. The commission comes from the store, not from you.</li>
        <li>{siteConfig.name} doesn&apos;t sell anything or take payments. You buy directly from the store.</li>
        <li>Prices and stock are provided by the person who posted the deal and can change at any time. Check the store before you buy.</li>
      </ul>
      <h2>Rules for people who post affiliate deals</h2>
      <ul>
        <li>The deal must be real and currently available at the advertised price.</li>
        <li>Affiliate links must be marked as affiliate links when the deal is created.</li>
        <li>Hidden redirects, cloaked links and misleading prices are removed, and repeat offenders lose their channel.</li>
      </ul>
      <p>
        Spotted a problem? <Link href="/contact">Contact us</Link>.
      </p>
    </>
  );
}
