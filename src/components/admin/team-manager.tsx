"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { AdminPermission } from "@/generated/prisma/enums";
import { PERMISSION_INFO } from "@/lib/moderation/policy";
import { addAdminAction, changeRoleAction, setPermissionsAction } from "@/server/modules/trust/actions";


function PermissionPicker({ value, onChange, presets }: { value: AdminPermission[]; onChange: (v: AdminPermission[]) => void; presets: Record<string, readonly AdminPermission[]> }) {
  const toggle = (p: AdminPermission) => onChange(value.includes(p) ? value.filter((x) => x !== p) : [...value, p]);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1.5">
        <span className="text-xs font-medium text-muted-foreground self-center">Start from:</span>
        {Object.entries(presets).map(([name, perms]) => (
          <Button key={name} type="button" size="sm" variant="outline" onClick={() => onChange([...perms])}>
            {name}
          </Button>
        ))}
      </div>
      <fieldset className="grid gap-1.5 sm:grid-cols-2">
        <legend className="sr-only">Permissions</legend>
        {(Object.keys(PERMISSION_INFO) as AdminPermission[]).map((p) => (
          <label key={p} className="flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 hover:bg-muted/50">
            <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={value.includes(p)} onChange={() => toggle(p)} />
            <span className="flex flex-col">
              <span className="text-sm font-medium">{PERMISSION_INFO[p].label}</span>
              <span className="text-xs text-muted-foreground">{PERMISSION_INFO[p].help}</span>
            </span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}

export function AddAdminButton({ presets }: { presets: Record<string, readonly AdminPermission[]> }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [perms, setPerms] = useState<AdminPermission[]>([...(presets.Moderator ?? [])]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>Add admin</Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await addAdminAction({ email, permissions: perms });
              if (!r.ok) return setError(r.message);
              toast.success("Admin added. They've been notified.");
              setOpen(false);
              setEmail("");
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>Add an admin</DialogTitle>
            <DialogDescription>They must already have a verified Outlert account. Give only the access they need.</DialogDescription>
          </DialogHeader>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Their email
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
          </label>
          <PermissionPicker value={perms} onChange={setPerms} presets={presets} />
          {error ? <p className="text-sm font-medium text-destructive" role="alert">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={pending || perms.length === 0}>Add admin</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditAccessButton({ userId, name, current, presets }: { userId: string; name: string; current: AdminPermission[]; presets: Record<string, readonly AdminPermission[]> }) {
  const [open, setOpen] = useState(false);
  const [perms, setPerms] = useState<AdminPermission[]>(current);
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">Edit access</Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{name}&apos;s access</DialogTitle>
          <DialogDescription>Changes apply on their next click.</DialogDescription>
        </DialogHeader>
        <PermissionPicker value={perms} onChange={setPerms} presets={presets} />
        <DialogFooter className="sm:justify-between">
          <Button
            type="button"
            variant="destructive"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await changeRoleAction({ userId, role: "USER" });
                if (!r.ok) return void toast.error(r.message);
                toast.success(`${name} was removed from the team`);
                setOpen(false);
              })
            }
          >
            Remove from team
          </Button>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button
              disabled={pending || perms.length === 0}
              onClick={() =>
                start(async () => {
                  const r = await setPermissionsAction({ userId, permissions: perms });
                  if (!r.ok) return void toast.error(r.message);
                  toast.success("Access updated");
                  setOpen(false);
                })
              }
            >
              Save access
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RoleButton({ userId, name, to }: { userId: string; name: string; to: "OWNER" | "ADMIN" }) {
  const [pending, start] = useTransition();
  const go = () =>
    start(async () => {
      const r = await changeRoleAction({ userId, role: to });
      if (!r.ok) return void toast.error(r.message);
      toast.success(to === "OWNER" ? `${name} is now an owner` : `${name} is now an admin`);
    });
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant="ghost" disabled={pending}>
          {to === "OWNER" ? "Make owner" : "Make admin"}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{to === "OWNER" ? `Make ${name} an owner?` : `Change ${name} to admin?`}</AlertDialogTitle>
          <AlertDialogDescription>{to === "OWNER" ? "Owners have full control of Outlert, including the team, settings and other owners." : "They keep every admin permission for now; you can trim it afterwards. Outlert always keeps at least one owner."}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={go}>{to === "OWNER" ? "Make owner" : "Change role"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
