import { NavLink } from "@/components/layout/nav-link";
import { mobileTabs } from "@/config/nav";

/** Bottom tab bar on phones (hidden from md up). Respects the iOS home-indicator safe area. */
export function MobileTabBar() {
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-[backdrop-filter]:bg-card/80 md:hidden"
    >
      <ul className="mx-auto flex max-w-md">
        {mobileTabs.map((item) => (
          <li key={item.href} className="flex-1">
            <NavLink
              href={item.href}
              match={item.match}
              className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-muted-foreground"
              activeClassName="text-primary"
            >
              <item.icon className="size-5.5" aria-hidden />
              {item.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
