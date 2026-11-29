import type { Metadata } from "next";
import Link from "next/link";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = { title: "Terms of Service", alternates: { canonical: "/terms" } };

// DRAFT for legal review before launch. See docs/DEVELOPMENT_PROGRESS.md § Legal.
export default function TermsPage() {
  const n = siteConfig.name;
  return (
    <>
      <h1>Terms of Service</h1>
      <p className="text-sm text-muted-foreground">Last updated: November 19, 2026</p>
      <p>
        These terms govern your use of {n} (the &ldquo;Service&rdquo;), operated by {siteConfig.legalEntity}. By
        creating an account or using the Service you agree to them. If you don&apos;t agree, please don&apos;t use {n}.
      </p>

      <h2>1. What {n} is, and isn&apos;t</h2>
      <p>
        {n} is a place to discover deals and connect with the businesses and people who offer them. We don&apos;t sell
        products, process payments, hold money, handle orders or deliver anything. Every purchase is made directly
        between you and the seller, on the seller&apos;s own terms, often on another website. We aren&apos;t a party to
        those transactions.
      </p>

      <h2>2. Your account</h2>
      <ul>
        <li>You must be at least 16 years old (or the age of digital consent where you live) to create an account.</li>
        <li>
          Give accurate information and keep your sign-in details secure. You&apos;re responsible for activity on your
          account.
        </li>
        <li>
          Tell us right away at {siteConfig.supportEmail} if you think your account was accessed without permission.
        </li>
      </ul>

      <h2 id="seller-rules" className="scroll-mt-24">
        3. Channels and deals (seller rules)
      </h2>
      <p>Anyone can create a free channel to share deals. If you post deals, you agree that:</p>
      <ul>
        <li>
          Prices, discounts, availability, dates and terms you post are accurate and you&apos;re entitled to offer them.
        </li>
        <li>
          An &ldquo;original price&rdquo; is a price you genuinely charged or that is genuinely and commonly charged. We
          label it as seller-provided.
        </li>
        <li>
          Price drops and percent-off deals offer at least the minimum discount shown in the deal editor. Deals below it
          can be saved as drafts but not published.
        </li>
        <li>Affiliate links are disclosed. We label them, and you won&apos;t hide them.</li>
        <li>
          You won&apos;t post prohibited items, counterfeit goods, misleading claims, spam or content you don&apos;t
          have rights to.
        </li>
        <li>
          You&apos;re responsible for honoring your offers and for complying with consumer-protection, tax and
          advertising laws.
        </li>
      </ul>
      <p>
        A &ldquo;Verified business&rdquo; badge means we checked business registration details. It isn&apos;t an
        endorsement of products or a guarantee of any transaction.
      </p>

      <h2>4. Acceptable use</h2>
      <p>
        Don&apos;t misuse the Service. That includes scraping it at scale, interfering with security features,
        impersonating others, harassing people, manipulating rankings or analytics (for example with bots or fake
        clicks), or using {n} for anything illegal.
      </p>

      <h2>5. Moderation</h2>
      <p>
        We may review, label, hide, remove or decline content and may suspend accounts that break these terms or put
        people at risk. When we take action on your content we&apos;ll tell you why where we can, and you can appeal
        from your dashboard.
      </p>

      <h2>6. Your content</h2>
      <p>
        You keep ownership of what you post. You give {siteConfig.legalEntity} a worldwide, non-exclusive, royalty-free
        licence to host, display, reproduce and distribute it to operate and promote the Service. The licence ends when
        you delete the content, except for copies we must keep for legal or safety reasons.
      </p>

      <h2>7. Disclaimers and liability</h2>
      <p>
        The Service is provided &ldquo;as is&rdquo;. Deals are posted by third parties and may change or end without
        notice. To the extent the law allows, {siteConfig.legalEntity} isn&apos;t liable for any purchase, product,
        service or dispute between you and a seller, or for indirect or consequential losses.
      </p>

      <h2>8. Ending your account</h2>
      <p>
        You can delete your account at any time in Settings → Security. We may suspend or close accounts that break
        these terms.
      </p>

      <h2>9. Changes</h2>
      <p>
        We&apos;ll post updates here and, for material changes, let you know in the app or by email before they take
        effect.
      </p>

      <h2>10. Contact</h2>
      <p>
        Questions? See our <Link href="/contact">contact page</Link> or read our{" "}
        <Link href="/privacy">Privacy Policy</Link>.
      </p>
    </>
  );
}
