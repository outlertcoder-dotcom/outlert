"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { updateSettingAction } from "@/server/modules/trust/actions";

export function SettingRow({ k, label, help, value, defaultValue, min, max, unit }: { k: string; label: string; help: string; value: number; defaultValue: number; min: number; max: number; unit?: string }) {
  const [v, setV] = useState(String(value));
  const [saved, setSaved] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const id = `s-${k.replace(/\W/g, "-")}`;
  return (
    <form
      noValidate
      className="grid gap-2 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await updateSettingAction({ key: k, value: Number(v) });
          if (!r.ok) return setError(r.fieldErrors?.value?.[0] ?? r.message);
          setError(null);
          setSaved(Number(v));
          toast.success(`${label} saved`);
        });
      }}
    >
      <div className="flex flex-col gap-0.5">
        <label htmlFor={id} className="font-medium">{label}</label>
        <p id={`${id}-help`} className="text-sm text-muted-foreground">
          {help} <span className="whitespace-nowrap">Default {defaultValue}{unit === "%" ? "%" : unit ? ` ${defaultValue === 1 ? unit.replace(/s$/, "") : unit}` : ""}.</span>
        </p>
        {error ? <p className="text-sm font-medium text-destructive" role="alert">{error}</p> : null}
      </div>
      <div className="flex items-center gap-2">
        <Input id={id} type="number" inputMode="numeric" min={min} max={max} step={1} value={v} onChange={(e) => setV(e.target.value)} className="w-24 tabular-nums" aria-describedby={`${id}-help`} />
        {unit ? <span className="w-14 text-sm text-muted-foreground">{unit}</span> : null}
        <Button type="submit" size="sm" variant="outline" disabled={pending || Number(v) === saved}>Save</Button>
      </div>
    </form>
  );
}
