"use client";

import { Bell, LayoutDashboard, LogOut, Plus, Settings, ShieldCheck, Store, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { authClient, useSession } from "@/lib/auth-client";

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

/** Header account area: sign-in buttons for visitors, avatar menu for members. */
export function AccountMenu({
  channelHandle,
  canModerate,
}: { channelHandle?: string | null; canModerate?: boolean } = {}) {
  const { data, isPending } = useSession();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  if (isPending) return <Skeleton className="size-9 rounded-full" />;

  if (!data) {
    return (
      <div className="flex items-center gap-2">
        <Button variant="ghost" asChild className="hidden sm:inline-flex">
          <Link href="/login">Sign in</Link>
        </Button>
        {/* Visitors go straight to sign-in and land on the deal form afterwards. */}
        <AddDealButton href={`/login?next=${encodeURIComponent(ADD_DEAL_PATH)}`} />
      </div>
    );
  }

  const { user } = data;

  async function onSignOut() {
    setSigningOut(true);
    const { error } = await authClient.signOut();
    if (error) {
      setSigningOut(false);
      return toast.error("Couldn't sign out. Please try again.");
    }
    router.push("/");
    router.refresh();
  }

  return (
    <div className="flex items-center gap-2">
      {/* The form's page guard sends members without a channel to /business/upgrade. */}
      <AddDealButton href={ADD_DEAL_PATH} />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            className="rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            aria-label={`Account menu for ${user.name}`}
          >
            <Avatar className="size-9">
              {user.image && <AvatarImage src={user.image} alt="" referrerPolicy="no-referrer" />}
              <AvatarFallback>{initials(user.name)}</AvatarFallback>
            </Avatar>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel className="font-normal">
            <p className="truncate font-semibold">{user.name}</p>
            <p className="truncate text-xs text-muted-foreground">{user.email}</p>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem asChild>
              <Link href="/dashboard">
                <LayoutDashboard /> Dashboard
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/dashboard/notifications">
                <Bell /> Notifications
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/dashboard/settings">
                <Settings /> Settings
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/dashboard/security">
                <ShieldCheck /> Security
              </Link>
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          {canModerate ? (
            <DropdownMenuItem asChild>
              <Link href="/admin">
                <ShieldCheck /> Admin
              </Link>
            </DropdownMenuItem>
          ) : null}
          {channelHandle ? (
            <>
              <DropdownMenuItem asChild>
                <Link href="/business/dashboard">
                  <Store /> Business dashboard
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href={`/channels/${channelHandle}`}>
                  <ExternalLink /> View @{channelHandle}
                </Link>
              </DropdownMenuItem>
            </>
          ) : (
            <DropdownMenuItem asChild>
              <Link href="/business/upgrade">
                <Store /> Sell on Outlert
              </Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={(e) => (e.preventDefault(), void onSignOut())} disabled={signingOut}>
            <LogOut /> {signingOut ? "Signing out…" : "Sign out"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

const ADD_DEAL_PATH = "/business/deals/new";

/** Header CTA. Icon-only on phones, "Add deal" from sm up. */
function AddDealButton({ href }: { href: string }) {
  return (
    <Button asChild size="sm" className="h-9">
      <Link href={href} aria-label="Add deal">
        <Plus className="size-4" aria-hidden />
        <span className="hidden sm:inline">Add deal</span>
      </Link>
    </Button>
  );
}
