import { BadgeCheck, Bell, ShieldCheck } from "lucide-react";
import { Logo, LogoMark } from "@/components/layout/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { siteConfig } from "@/config/site";

/** Auth screens: brand panel on large screens, a focused single column everywhere else. */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      {/* Brand panel: one solid deep teal (same in both themes), no decoration; the words do the work. */}
      <aside className="relative hidden bg-[#0b3f3b] p-10 text-white lg:flex lg:flex-col">
        <div className="flex items-center gap-2">
          <LogoMark className="[--deal:#ff5c77] [--primary-foreground:#0b3f3b] [--primary:#ffffff]" />
          <span className="font-display text-[1.3rem] leading-none font-extrabold tracking-tight">{siteConfig.name}</span>
        </div>
        <div className="relative mt-auto max-w-md">
          <h2 className="text-display font-bold text-balance">
            Never miss a deal from the places you love.
          </h2>
          <ul className="mt-8 space-y-4 text-[15px] text-white/85">
            <li className="flex gap-3">
              <Bell className="mt-0.5 size-5 shrink-0" aria-hidden />
              Follow shops and sellers and get their new deals first.
            </li>
            <li className="flex gap-3">
              <BadgeCheck className="mt-0.5 size-5 shrink-0" aria-hidden />
              Verified business badges and honest price labels.
            </li>
            <li className="flex gap-3">
              <ShieldCheck className="mt-0.5 size-5 shrink-0" aria-hidden />
              We never handle your payments. You buy directly from the seller.
            </li>
          </ul>
        </div>
      </aside>
      <div className="flex flex-col">
        <header className="flex h-16 items-center justify-between px-4 sm:px-6">
          <Logo />
          <ThemeToggle />
        </header>
        <main id="main" className="flex flex-1 items-start justify-center px-4 pt-4 pb-12 sm:items-center sm:px-6">
          <div className="w-full max-w-[420px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
