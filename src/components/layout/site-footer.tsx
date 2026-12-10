import Link from "next/link";
import { LogoMark } from "@/components/layout/logo";
import { siteConfig } from "@/config/site";

const COLUMNS = [
  {
    title: "Discover",
    links: [
      { href: "/deals", label: "All deals" },
      { href: "/trending", label: "Trending" },
      { href: "/categories", label: "Categories" },
      { href: "/channels", label: "Shops" },
    ],
  },
  {
    title: "Sell",
    links: [{ href: "/business/upgrade", label: "Post deals free" }],
  },
  {
    title: "Help & legal",
    links: [
      { href: "/contact", label: "Contact" },
      { href: "/terms", label: "Terms" },
      { href: "/privacy", label: "Privacy" },
      { href: "/affiliate-disclosure", label: "Affiliate disclosure" },
    ],
  },
] as const;

/** Site footer. Only links to pages that exist. */
export function SiteFooter() {
  return (
    <footer className="border-t px-4 pt-10 pb-24 text-sm sm:px-6 md:pb-10 lg:px-10 xl:px-12">
      <div className="mx-auto w-full max-w-[1760px]">
      <div className="grid grid-cols-2 gap-8 sm:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))]">
        <div className="col-span-2 max-w-xs sm:col-span-1">
          <Link href="/" className="inline-flex items-center gap-2 font-display text-lg font-extrabold tracking-tight">
            <LogoMark className="size-7" />
            {siteConfig.name}
          </Link>
          <p className="mt-3 text-muted-foreground">
            {siteConfig.name} connects you with sellers. We never take payments: you buy directly from the shop or on their website.
          </p>
        </div>
        {COLUMNS.map((col) => (
          <nav key={col.title} aria-label={col.title}>
            <h2 className="font-semibold">{col.title}</h2>
            <ul className="mt-3 flex flex-col gap-2">
              {col.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="text-muted-foreground hover:text-foreground hover:underline">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <p className="mt-8 border-t pt-5 text-xs text-muted-foreground">
        © {siteConfig.name}. Prices and availability are set by each seller and can change.
      </p>
      </div>
    </footer>
  );
}
