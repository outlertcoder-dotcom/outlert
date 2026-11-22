"use client";

import { ArrowDown, ArrowUp, Pencil, Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { CategoryIcon } from "@/components/categories/category-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { createCategoryAction, moveCategoryAction, updateCategoryAction } from "@/server/modules/trust/actions";

type Cat = { id: string; slug: string; name: string; description: string | null; icon: string | null; isActive: boolean; _count: { deals: number; channels: number } };

function CategoryForm({ initial, parentName, onSubmit, submitLabel }: { initial?: Cat; parentName?: string; onSubmit: (v: { name: string; description: string | null; icon: string | null; isActive: boolean }) => Promise<boolean>; submitLabel: string }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [icon, setIcon] = useState(initial?.icon ?? "");
  const [isActive, setActive] = useState(initial?.isActive ?? true);
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => void (await onSubmit({ name, description: description || null, icon: icon || null, isActive })));
      }}
    >
      <DialogHeader>
        <DialogTitle>{initial ? `Edit ${initial.name}` : parentName ? `New subcategory in ${parentName}` : "New category"}</DialogTitle>
        <DialogDescription>{initial ? `Address: /categories/${initial.slug} (doesn't change).` : "The web address is created from the name and can't be changed later."}</DialogDescription>
      </DialogHeader>
      <label className="flex flex-col gap-1.5 text-sm font-medium">Name<Input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="flex flex-col gap-1.5 text-sm font-medium"><span>Description <span className="font-normal text-muted-foreground">(optional)</span></span><Textarea rows={2} maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        <span>Icon <span className="font-normal text-muted-foreground">(Lucide name, e.g. shopping-bag)</span></span>
        <span className="flex items-center gap-2"><Input maxLength={40} value={icon} onChange={(e) => setIcon(e.target.value)} className="flex-1" /><span className="grid size-10 place-items-center rounded-lg border"><CategoryIcon icon={icon || null} className="size-5" /></span></span>
      </label>
      {initial ? (
        <label className="flex items-center justify-between gap-4 rounded-lg border p-3 text-sm">
          <span className="flex flex-col"><span className="font-medium">Visible</span><span className="text-muted-foreground">Hidden categories disappear from menus and the deal editor. Existing deals keep them.</span></span>
          <Switch checked={isActive} onCheckedChange={setActive} aria-label="Visible" />
        </label>
      ) : null}
      <DialogFooter><Button type="submit" disabled={pending || name.trim().length < 2}>{submitLabel}</Button></DialogFooter>
    </form>
  );
}

export function NewCategoryButton({ parentId, parentName, variant = "default" }: { parentId?: string; parentName?: string; variant?: "default" | "ghost" }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant={variant}><Plus aria-hidden /> {parentId ? "Subcategory" : "New category"}</Button>
      </DialogTrigger>
      <DialogContent>
        <CategoryForm
          parentName={parentName}
          submitLabel="Create"
          onSubmit={async (v) => {
            const r = await createCategoryAction({ ...v, parentId: parentId ?? null });
            if (!r.ok) return toast.error(r.fieldErrors?.name?.[0] ?? r.fieldErrors?.icon?.[0] ?? r.message), false;
            toast.success(`Created ${v.name}`);
            setOpen(false);
            return true;
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

export function CategoryRow({ c, first, last, sub }: { c: Cat; first: boolean; last: boolean; sub?: boolean }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const move = (dir: "up" | "down") => start(async () => { const r = await moveCategoryAction({ id: c.id, dir }); if (!r.ok) toast.error(r.message); });
  return (
    <div className={`flex items-center gap-3 py-2.5 ${sub ? "pl-9" : ""}`}>
      <span className="grid size-8 shrink-0 place-items-center rounded-md bg-muted"><CategoryIcon icon={c.icon} className="size-4" /></span>
      <span className="min-w-0 flex-1">
        <span className={`font-medium ${c.isActive ? "" : "text-muted-foreground line-through"}`}>{c.name}</span>{" "}
        {!c.isActive ? <Badge variant="muted">Hidden</Badge> : null}
        <span className="block text-xs text-muted-foreground">/{c.slug} · {c._count.deals} deals{c._count.channels ? ` · ${c._count.channels} channels` : ""}</span>
      </span>
      <Button size="icon-sm" variant="ghost" disabled={pending || first} onClick={() => move("up")} aria-label={`Move ${c.name} up`}><ArrowUp aria-hidden /></Button>
      <Button size="icon-sm" variant="ghost" disabled={pending || last} onClick={() => move("down")} aria-label={`Move ${c.name} down`}><ArrowDown aria-hidden /></Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild><Button size="icon-sm" variant="ghost" aria-label={`Edit ${c.name}`}><Pencil aria-hidden /></Button></DialogTrigger>
        <DialogContent>
          <CategoryForm
            initial={c}
            submitLabel="Save"
            onSubmit={async (v) => {
              const r = await updateCategoryAction({ id: c.id, ...v });
              if (!r.ok) return toast.error(r.fieldErrors?.name?.[0] ?? r.fieldErrors?.icon?.[0] ?? r.message), false;
              toast.success("Saved");
              setOpen(false);
              return true;
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
