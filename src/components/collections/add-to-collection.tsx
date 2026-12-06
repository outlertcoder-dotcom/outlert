"use client";

import { Check, FolderPlus, Lock, Plus, Globe } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/cn";
import { collectionsForDealAction, createCollectionAction, toggleInCollectionAction } from "@/server/modules/collections/actions";

type Row = { id: string; name: string; isPublic: boolean; has: boolean };

/** "Add to collection": loads the member's collections when opened; one tap adds or removes. */
export function AddToCollection({ dealId, signedIn, returnTo, className, label = "Add to collection" }: { dealId: string; signedIn: boolean; returnTo: string; className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [pending, start] = useTransition();

  if (!signedIn) {
    return (
      <Button asChild variant="outline" className={className}>
        <Link aria-label={label === "Add to collection" ? undefined : "Add to collection"} href={`/login?next=${encodeURIComponent(returnTo)}`}>
          <FolderPlus aria-hidden /> {label}
        </Link>
      </Button>
    );
  }
  const load = () =>
    start(async () => {
      const r = await collectionsForDealAction({ dealId });
      if (r.ok) setRows(r.data);
      else toast.error(r.message);
    });
  const toggle = (row: Row) =>
    start(async () => {
      setRows((rs) => rs?.map((x) => (x.id === row.id ? { ...x, has: !x.has } : x)) ?? null);
      const r = await toggleInCollectionAction({ id: row.id, dealId, add: !row.has });
      if (!r.ok) {
        setRows((rs) => rs?.map((x) => (x.id === row.id ? { ...x, has: row.has } : x)) ?? null);
        return void toast.error(r.message);
      }
      toast.success(row.has ? `Removed from ${row.name}` : `Added to ${row.name}`);
    });
  const create = () =>
    start(async () => {
      const r = await createCollectionAction({ name, dealId });
      if (!r.ok) return void toast.error(r.fieldErrors?.name?.[0] ?? r.message);
      setRows((rs) => [{ id: r.data.id, name: name.trim(), isPublic: false, has: true }, ...(rs ?? [])]);
      toast.success(`Added to ${name.trim()}`);
      setName("");
      setCreating(false);
    });

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o && rows === null) load();
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline" className={className} aria-label={label === "Add to collection" ? undefined : "Add to collection"}>
          <FolderPlus aria-hidden /> {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="center" className="w-72 p-2">
        <p className="px-2 pt-1 pb-2 text-sm font-semibold">Save to a collection</p>
        {rows === null ? (
          <p className="px-2 py-3 text-sm text-muted-foreground" role="status">Loading…</p>
        ) : (
          <ul className="flex max-h-64 flex-col overflow-y-auto" aria-label="Your collections">
            {rows.length === 0 ? <li className="px-2 py-2 text-sm text-muted-foreground">No collections yet.</li> : null}
            {rows.map((r) => (
              <li key={r.id}>
                <button type="button" aria-pressed={r.has} disabled={pending} onClick={() => toggle(r)} className="flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left text-sm hover:bg-muted">
                  <span className={cn("flex size-4.5 shrink-0 items-center justify-center rounded border", r.has && "border-primary bg-primary text-primary-foreground")}>{r.has ? <Check className="size-3.5" aria-hidden /> : null}</span>
                  <span className="min-w-0 flex-1 truncate">{r.name}</span>
                  {r.isPublic ? <Globe className="size-3.5 text-muted-foreground" aria-label="Shared" /> : <Lock className="size-3.5 text-muted-foreground" aria-label="Private" />}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-1 border-t pt-2">
          {creating ? (
            <form
              className="flex gap-2 px-1"
              onSubmit={(e) => {
                e.preventDefault();
                create();
              }}
            >
              <label htmlFor={`new-col-${dealId}`} className="sr-only">
                Collection name
              </label>
              <Input id={`new-col-${dealId}`} autoFocus maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Birthday gifts" className="h-9" />
              <Button type="submit" size="sm" disabled={pending || !name.trim()}>
                Create
              </Button>
            </form>
          ) : (
            <button type="button" onClick={() => setCreating(true)} className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-sm font-medium text-primary hover:bg-muted">
              <Plus className="size-4" aria-hidden /> New collection
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
