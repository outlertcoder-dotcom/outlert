"use client";

import { MapPin, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { deleteSavedSearchAction, searchAlertsAction } from "@/server/modules/discovery/actions";

export function SavedSearchRow({ s }: { s: { id: string; label: string; href: string; placeLabel: string | null; alerts: boolean; lastNotifiedAt: string | null } }) {
  const [alerts, setAlerts] = useState(s.alerts);
  const [pending, start] = useTransition();
  return (
    <li className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col gap-0.5">
        <Link href={s.href} className="truncate font-medium hover:underline">{s.label}</Link>
        <span className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
          {s.placeLabel ? <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" aria-hidden /> Near {s.placeLabel}</span> : <span>Everywhere</span>}
          {s.lastNotifiedAt ? <span>Last alert {new Date(s.lastNotifiedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span> : null}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          <Switch
            checked={alerts}
            disabled={pending}
            onCheckedChange={(v) =>
              start(async () => {
                setAlerts(v);
                const r = await searchAlertsAction({ id: s.id, alerts: v });
                if (!r.ok) {
                  setAlerts(!v);
                  toast.error(r.message);
                }
              })
            }
            aria-label={`Alerts for ${s.label}`}
          />
          Alerts
        </label>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Delete saved search ${s.label}`}
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await deleteSavedSearchAction({ id: s.id });
              if (!r.ok) return void toast.error(r.message);
              toast.success("Saved search deleted");
            })
          }
        >
          <Trash2 aria-hidden />
        </Button>
      </div>
    </li>
  );
}
