import { BadgeCheck, Bell, ShieldCheck, Tag } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { siteConfig } from "@/config/site";

/** Auth screens: brand panel on large screens, a focused single column everywhere else. */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-primary to-[#163c9e] p-10 text-white lg:flex lg:flex-col dark:to-[#0b1a44]">
        <div
          className="pointer-events-none absolute -top-24 -right-24 size-96 rounded-full bg-white/10 blur-3xl"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute bottom-0 left-0 size-80 rounded-full bg-white/5 blur-2xl"
          aria-hidden
        />
        <div className="relative flex items-center gap-2 text-lg font-bold">
          <span className="flex size-8 items-center justify-center rounded-lg bg-white/15">
            <Tag className="size-4.5" aria-hidden />
          </span>
          {siteConfig.name}
        </div>
        <div className="relative mt-auto max-w-md">
          <h2 className="text-4xl leading-tight font-bold tracking-tight text-balance">
            Never miss a deal from the places you love.
          </h2>
          <ul className="mt-8 space-y-4 text-white/90">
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
