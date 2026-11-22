"use client";

import { Laptop, Loader2, Smartphone, Tablet } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDateTime, formatRelative } from "@/lib/time";
import { revokeOtherSessionsAction, revokeSessionAction } from "@/server/modules/account/actions";
import type { SessionRow } from "@/server/modules/account/service";

const ICON = { mobile: Smartphone, tablet: Tablet, desktop: Laptop };

export function SessionsSection({ sessions, timeZone }: { sessions: SessionRow[]; timeZone?: string }) {
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [pendingAll, startAll] = useTransition();
  const others = sessions.filter((s) => !s.current).length;

  async function revoke(id: string) {
    setPendingId(id);
    const r = await revokeSessionAction({ sessionId: id });
    setPendingId(null);
    if (r.ok) toast.success("Signed out that device");
    else toast.error(r.message);
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="-mx-5 -mt-5 divide-y sm:-mx-6 [&:last-child]:-mb-5">
        {sessions.map((s) => {
          const Icon = ICON[s.device];
          return (
            <li key={s.id} className="flex items-center gap-4 px-5 py-4 sm:px-6">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted">
                <Icon className="size-5 text-muted-foreground" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  {s.label}
                  {s.current && <Badge variant="success">This device</Badge>}
                </p>
                <p className="text-sm text-muted-foreground">
                  {s.ip ? `${s.ip} · ` : ""}
                  <span title={formatDateTime(s.lastActiveAt, { timeZone })}>
                    Active {formatRelative(s.lastActiveAt)}
                  </span>
                  {" · "}Signed in {formatDateTime(s.createdAt, { style: "date", timeZone })}
                </p>
              </div>
              {!s.current && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => revoke(s.id)}
                  disabled={pendingId === s.id}
                  aria-label={`Sign out ${s.label}`}
                >
                  {pendingId === s.id && <Loader2 className="animate-spin" aria-hidden />}
                  Sign out
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {others > 0 && (
        <Button
          variant="outline"
          className="self-start"
          disabled={pendingAll}
          onClick={() =>
            startAll(async () => {
              const r = await revokeOtherSessionsAction();
              if (r.ok) toast.success(`Signed out of ${r.data.count} other device${r.data.count === 1 ? "" : "s"}`);
              else toast.error(r.message);
            })
          }
        >
          {pendingAll && <Loader2 className="animate-spin" aria-hidden />}
          Sign out of all other devices
        </Button>
      )}
    </div>
  );
}
