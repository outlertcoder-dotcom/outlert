"use client";

import { Lock } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import type { NotificationType } from "@/generated/prisma/enums";
import { setNotificationPreferenceAction } from "@/server/modules/account/actions";

type Pref = {
  type: NotificationType;
  label: string;
  description: string;
  audience: "member" | "business" | "staff" | "all";
  lockedInApp: boolean;
  inApp: boolean;
  email: boolean;
};

/** Per-type in-app / email toggles. Changes save instantly (optimistic, rolled back on error). */
export function NotificationPreferences({ initial, isSeller, isModerator = false }: { initial: Pref[]; isSeller: boolean; isModerator?: boolean }) {
  const [prefs, setPrefs] = useState(initial);
  const [, start] = useTransition();
  const visible = prefs.filter((p) => (p.audience === "business" ? isSeller : p.audience === "staff" ? isModerator : true));

  function toggle(type: NotificationType, channel: "inApp" | "email", enabled: boolean) {
    const prev = prefs;
    setPrefs((ps) => ps.map((p) => (p.type === type ? { ...p, [channel]: enabled } : p)));
    start(async () => {
      const r = await setNotificationPreferenceAction({ type, channel, enabled });
      if (!r.ok) {
        setPrefs(prev);
        toast.error(r.message);
      } else {
        // One shared toast id: rapid toggles update a single confirmation.
        toast.success("Preference saved", { id: "notification-pref" });
      }
    });
  }

  return (
    <div className="-mx-5 sm:-mx-6">
      <div className="hidden grid-cols-[1fr_72px_72px] gap-2 border-b px-5 pb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase sm:grid sm:px-6">
        <span>Notification</span>
        <span className="text-center">In app</span>
        <span className="text-center">Email</span>
      </div>
      <ul className="divide-y">
        {visible.map((p) => (
          <li
            key={p.type}
            className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-3 px-5 py-4 sm:grid-cols-[1fr_72px_72px] sm:px-6"
          >
            <div className="col-span-2 sm:col-span-1">
              <p className="text-sm font-medium">{p.label}</p>
              <p className="text-sm text-muted-foreground">{p.description}</p>
            </div>
            <label className="flex items-center gap-2 sm:justify-center">
              <span className="text-sm text-muted-foreground sm:sr-only">In app</span>
              {p.lockedInApp ? (
                <span
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground"
                  title="Always on for your security"
                >
                  <Lock className="size-3.5" aria-hidden /> Always
                </span>
              ) : (
                <Switch
                  checked={p.inApp}
                  onCheckedChange={(v) => toggle(p.type, "inApp", v)}
                  aria-label={`${p.label}: in app`}
                />
              )}
            </label>
            <label className="flex items-center justify-end gap-2 sm:justify-center">
              <span className="text-sm text-muted-foreground sm:sr-only">Email</span>
              <Switch
                checked={p.email}
                onCheckedChange={(v) => toggle(p.type, "email", v)}
                aria-label={`${p.label}: email`}
              />
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
