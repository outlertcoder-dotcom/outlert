"use client";

import { Globe, Lock, Pencil, Plus, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { createCollectionAction, deleteCollectionAction, toggleInCollectionAction, updateCollectionAction } from "@/server/modules/collections/actions";

function CollectionForm({ initial, submit, onDone, title, label }: { initial?: { name: string; description: string | null; isPublic: boolean }; submit: (v: { name: string; description: string; isPublic: boolean }) => Promise<{ ok: boolean; message?: string }>; onDone: () => void; title: string; label: string }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [isPublic, setIsPublic] = useState(initial?.isPublic ?? false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await submit({ name, description, isPublic });
          if (!r.ok) return setError(r.message ?? "Something went wrong.");
          onDone();
        });
      }}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>Collections are private unless you share them.</DialogDescription>
      </DialogHeader>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Name
        <Input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Description <span className="font-normal text-muted-foreground">(optional)</span>
        <Textarea rows={2} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />
      </label>
      <label className="flex items-center justify-between gap-4 rounded-lg border p-3 text-sm">
        <span className="flex flex-col">
          <span className="font-medium">Share with a link</span>
          <span className="text-muted-foreground">Anyone with the link can see it. Your name shows as your first name only.</span>
        </span>
        <Switch checked={isPublic} onCheckedChange={setIsPublic} aria-label="Share with a link" />
      </label>
      {error ? <p className="text-sm font-medium text-destructive" role="alert">{error}</p> : null}
      <DialogFooter>
        <Button type="submit" disabled={pending || !name.trim()}>{label}</Button>
      </DialogFooter>
    </form>
  );
}

export function NewCollectionButton() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button><Plus aria-hidden /> New collection</Button>
      </DialogTrigger>
      <DialogContent>
        <CollectionForm
          title="New collection"
          label="Create"
          submit={async (v) => {
            const r = await createCollectionAction(v);
            if (r.ok) router.push(`/collections/${r.data.id}`);
            return r;
          }}
          onDone={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

export function EditCollection({ id, name, description, isPublic }: { id: string; name: string; description: string | null; isPublic: boolean }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap gap-2">
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button variant="outline" size="sm"><Pencil aria-hidden /> Edit</Button>
        </DialogTrigger>
        <DialogContent>
          <CollectionForm
            title="Edit collection"
            label="Save"
            initial={{ name, description, isPublic }}
            submit={(v) => updateCollectionAction({ id, ...v, description: v.description || null })}
            onDone={() => {
              setOpen(false);
              toast.success("Collection updated");
            }}
          />
        </DialogContent>
      </Dialog>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="ghost" size="sm" className="text-destructive" disabled={pending}><Trash2 aria-hidden /> Delete</Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{name}”?</AlertDialogTitle>
            <AlertDialogDescription>The collection is deleted. The deals themselves aren&apos;t affected.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                start(async () => {
                  const r = await deleteCollectionAction({ id });
                  if (!r.ok) return void toast.error(r.message);
                  router.push("/dashboard/collections");
                })
              }
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function VisibilityNote({ isPublic }: { isPublic: boolean }) {
  return isPublic ? (
    <span className="inline-flex items-center gap-1"><Globe className="size-3.5" aria-hidden /> Shared — anyone with the link can see it</span>
  ) : (
    <span className="inline-flex items-center gap-1"><Lock className="size-3.5" aria-hidden /> Private — only you can see it</span>
  );
}

export function RemoveFromCollection({ id, dealId, title }: { id: string; dealId: string; title: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await toggleInCollectionAction({ id, dealId, add: false });
          if (!r.ok) return void toast.error(r.message);
          toast.success("Removed from collection");
        })
      }
      className="absolute top-13 right-2 z-20 inline-flex size-9 items-center justify-center rounded-full bg-background/90 text-foreground shadow-sm hover:bg-background"
      aria-label={`Remove ${title} from this collection`}
    >
      <X className="size-4" aria-hidden />
    </button>
  );
}
