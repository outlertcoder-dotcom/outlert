import type { Metadata } from "next";
import Link from "next/link";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = { title: "Privacy Policy", alternates: { canonical: "/privacy" } };

// DRAFT for legal review before launch (CCPA/CPRA now; GDPR when expanding).
export default function PrivacyPage() {
  const n = siteConfig.name;
  return (
    <>
      <h1>Privacy Policy</h1>
      <p className="text-sm text-muted-foreground">Last updated: November 19, 2026</p>
      <p>
        This policy explains what {siteConfig.legalEntity} collects when you use {n}, why, and the choices you have. We
        don&apos;t sell your personal information.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>
          <strong>Account details:</strong> name, email, password (stored only as a secure hash), and, if you use
          Google, your Google name, email and profile photo.
        </li>
        <li>
          <strong>Profile and preferences:</strong> country, postal code, time zone, interests and notification settings
          you choose.
        </li>
        <li>
          <strong>Activity on {n}:</strong> deals you save or view, channels you follow, searches, reports, and clicks
          to sellers.
        </li>
        <li>
          <strong>Security data:</strong> sign-in times, device and browser type, and IP address, used to keep your
          account safe.
        </li>
        <li>
          <strong>Channel information:</strong> if you create a channel, the business details you publish and, for
          verification, documents you submit.
        </li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To run your account and show you relevant deals and channels.</li>
        <li>
          To send service emails (verification, password resets, security alerts) and the notifications you turn on.
        </li>
        <li>
          To prevent fraud, spam and abuse, and to enforce our <Link href="/terms">Terms</Link>.
        </li>
        <li>
          To give sellers aggregated statistics (views, clicks, saves). Sellers never see who you are from these
          numbers.
        </li>
      </ul>

      <h2>Who we share it with</h2>
      <p>
        Service providers that operate {n} for us under contract: hosting (Vercel), database (Neon), file storage
        (Cloudflare), email (Resend), rate limiting (Upstash), bot protection (Cloudflare Turnstile) and Google if you
        choose Google sign-in. We share information when the law requires it or to protect people from harm. When you
        click to a seller&apos;s website, that site&apos;s own privacy policy applies.
      </p>

      <h2>Your location</h2>
      <p>
        We use an approximate location to show deals near you first: a city you pick (stored in a cookie on your device), the
        home city or postal code in your profile, or a city-level estimate from your internet connection. If you tap &ldquo;Use my
        current location&rdquo;, your browser&apos;s position is rounded to about 1 km and turned into the nearest city; we
        don&apos;t keep a history of where you&apos;ve been. You can switch to &ldquo;Everywhere&rdquo; at any time.
      </p>
      <p>
        Sellers can pin their shop on a map. Unless a seller chooses to show their street address, buyers only see an
        approximate location (about 1 km).
      </p>

      <h2>Analytics</h2>
      <p>
        We measure views and clicks without advertising trackers. Visitors who aren&apos;t signed in are counted with a
        daily-rotating, one-way identifier, not a cross-site cookie.
      </p>

      <h2>Your choices and rights</h2>
      <ul>
        <li>Download a copy of your data or delete your account at any time in Settings → Security.</li>
        <li>Turn notification types and emails on or off in Settings.</li>
        <li>
          California residents can request access, correction or deletion and won&apos;t be discriminated against for
          doing so.
        </li>
      </ul>

      <h2>Retention</h2>
      <p>
        We keep your data while your account is open. After you delete your account we remove personal data within 30
        days, except records we must keep for legal, security or fraud-prevention reasons. Raw analytics events are kept
        for up to 13 months.
      </p>

      <h2>Security</h2>
      <p>
        We use encryption in transit, hashed passwords, optional two-factor authentication, breached-password checks and
        strict access controls. No system is perfectly secure; please use a unique password.
      </p>

      <h2>Children</h2>
      <p>{n} isn&apos;t for children under 16, and we don&apos;t knowingly collect their data.</p>

      <h2>Contact</h2>
      <p>
        Email <a href={`mailto:${siteConfig.supportEmail}`}>{siteConfig.supportEmail}</a> with any privacy question or
        request.
      </p>
      <footer className="mt-10 border-t pt-4 text-xs text-muted-foreground">
        Geodata &copy;{" "}
        <a href="https://www.geonames.org/" rel="noopener noreferrer" target="_blank">
          GeoNames<span className="sr-only"> (opens in a new tab)</span>
        </a>{" "}
        (
        <a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener noreferrer license" target="_blank">
          CC BY 4.0<span className="sr-only"> (opens in a new tab)</span>
        </a>
        ). Map tiles &copy;{" "}
        <a href="https://www.openstreetmap.org/copyright" rel="noopener noreferrer" target="_blank">
          OpenStreetMap contributors<span className="sr-only"> (opens in a new tab)</span>
        </a>
        .
      </footer>
    </>
  );
}
