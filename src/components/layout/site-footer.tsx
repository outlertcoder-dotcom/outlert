import Link from "next/link";
import { siteConfig } from "@/config/site";

/** Site footer. Only links to pages that exist. */
export function SiteFooter() {
  return (
    <footer className="border-t px-4 py-6 pb-24 text-sm text-muted-foreground sm:px-6 md:pb-6 lg:px-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p>
          {siteConfig.name} connects you with sellers. Purchases happen directly with the seller or on their website.
        </p>
        <nav aria-label="Legal" className="flex shrink-0 flex-wrap gap-x-4 gap-y-1">
          <Link href="/terms" className="hover:text-foreground hover:underline">
            Terms
          </Link>
          <Link href="/privacy" className="hover:text-foreground hover:underline">
            Privacy
          </Link>
          <Link href="/affiliate-disclosure" className="hover:text-foreground hover:underline">
            Affiliates
          </Link>
          <Link href="/contact" className="hover:text-foreground hover:underline">
            Contact
          </Link>
        </nav>
      </div>
    </footer>
  );
}
