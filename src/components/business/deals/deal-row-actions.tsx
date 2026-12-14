"use client";

import { DEAL_END_LABEL, dealEndOnDate, easternDate } from "@/lib/deals/expiry";
import {
  Archive,
  Copy,
  ExternalLink,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
  Undo2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import type { DealStatus } from "@/generated/prisma/enums";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { canSeller } from "@/lib/deals/lifecycle";
import { changeDealStatusAction, duplicateDealAction } from "@/server/modules/deals/actions";

type Action = "withdraw" | "pause" | "resume" | "archive" | "restore" | "renew" | "delete";

const DONE: Record<Action, string> = {
  withdraw: "Moved back to drafts",
  pause: "Deal paused",
  resume: "Deal is live again",
  archive: "Deal archived",
  restore: "Restored to drafts",
  renew: "Deal renewed",
  delete: "Deal deleted",
};

export function DealRowActions({
  dealId,
  status,
  title,
  href,
}: {
  dealId: string;
  status: DealStatus;
  title: string;
  href: string | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState<null | "delete" | "renew">(null);
  const [renewOn, setRenewOn] = useState(() => easternDate(new Date(Date.now() + 14 * 86_400_000)));
  const [minRenew] = useState(() => easternDate(new Date()));
  const [maxRenew] = useState(() => easternDate(new Date(Date.now() + 365 * 86_400_000)));

  const run = (action: Action, expiresAt?: string | null) =>
    start(async () => {
      const r = await changeDealStatusAction({ dealId, action, expiresAt });
      if (!r.ok) return void toast.error(r.message);
      if (action === "resume" && r.data.status === "EXPIRED")
        toast.info("Its end date has passed, so it's now expired. Renew it to go live.");
      else if (r.data.status === "PENDING_REVIEW") toast.success("Sent for review. We'll notify you when it's live.");
      else toast.success(DONE[action]);
      setConfirm(null);
    });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={`Actions for ${title}`} disabled={pending}>
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          {canSeller("edit", status) ? (
            <DropdownMenuItem asChild>
              <Link href={`/business/deals/${dealId}/edit`}>
                <Pencil /> Edit
              </Link>
            </DropdownMenuItem>
          ) : null}
          {status === "DRAFT" || status === "REJECTED" ? (
            <DropdownMenuItem asChild>
              <Link href={`/business/deals/${dealId}/edit#publish`}>
                <Send /> Review &amp; publish
              </Link>
            </DropdownMenuItem>
          ) : null}
          {href && (status === "PUBLISHED" || status === "EXPIRED") ? (
            <DropdownMenuItem asChild>
              <a href={href} target="_blank" rel="noopener">
                <ExternalLink /> View on Outlert
              </a>
            </DropdownMenuItem>
          ) : null}
          {canSeller("pause", status) ? (
            <DropdownMenuItem onSelect={() => run("pause")}>
              <Pause /> Pause
            </DropdownMenuItem>
          ) : null}
          {canSeller("resume", status) ? (
            <DropdownMenuItem onSelect={() => run("resume")}>
              <Play /> Resume
            </DropdownMenuItem>
          ) : null}
          {canSeller("renew", status) ? (
            <DropdownMenuItem onSelect={() => setConfirm("renew")}>
              <RefreshCw /> Renew
            </DropdownMenuItem>
          ) : null}
          {canSeller("withdraw", status) ? (
            <DropdownMenuItem onSelect={() => run("withdraw")}>
              <Undo2 /> Withdraw from review
            </DropdownMenuItem>
          ) : null}
          {canSeller("restore", status) ? (
            <DropdownMenuItem onSelect={() => run("restore")}>
              <RotateCcw /> Restore to drafts
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            onSelect={() =>
              start(async () => {
                const r = await duplicateDealAction({ dealId });
                if (!r.ok) return void toast.error(r.message);
                toast.success("Copied to a new draft");
                router.push(`/business/deals/${r.data.dealId}/edit`);
              })
            }
          >
            <Copy /> Duplicate
          </DropdownMenuItem>
          {canSeller("archive", status) || canSeller("delete", status) ? <DropdownMenuSeparator /> : null}
          {canSeller("archive", status) ? (
            <DropdownMenuItem onSelect={() => run("archive")}>
              <Archive /> Archive
            </DropdownMenuItem>
          ) : null}
          {canSeller("delete", status) ? (
            <DropdownMenuItem
              onSelect={() => setConfirm("delete")}
              className="text-destructive focus:text-destructive [&_svg]:text-destructive"
            >
              <Trash2 /> Delete
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={confirm === "delete"} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this deal?</AlertDialogTitle>
            <AlertDialogDescription>
              &ldquo;{title}&rdquo; will disappear from Outlert and from your list. Links to it will stop working.
              Archive it instead if you might reuse it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                run("delete");
              }}
            >
              Delete deal
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirm === "renew"} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Renew this deal</AlertDialogTitle>
            <AlertDialogDescription>
              Pick a new end date. The deal ends at {DEAL_END_LABEL} on that day. Renewed deals go back into feeds as
              fresh, after the usual checks.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            New end date
            <input
              type="date"
              required
              value={renewOn}
              min={minRenew}
              max={maxRenew}
              onChange={(e) => setRenewOn(e.target.value)}
              className="h-10 rounded-md border bg-card px-3 text-sm font-normal"
            />
          </label>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                const end = dealEndOnDate(renewOn);
                if (!end) return void toast.error("Pick the date the deal ends.");
                run("renew", end.toISOString());
              }}
            >
              Renew deal
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
