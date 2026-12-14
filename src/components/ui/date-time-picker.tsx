"use client";

import "react-day-picker/style.css";
import { CalendarDays, X } from "lucide-react";
import { useId, useRef, useState, type Ref } from "react";
import { DayPicker } from "react-day-picker";
import { Button } from "@/components/ui/button";
import { PickerPanel } from "@/components/ui/picker-panel";
import { cn } from "@/lib/cn";
import { zonedParts, zonedTimeToUtc, type WallClock } from "@/lib/time";

export type DateTimePreset = { label: string; at: (now: Date, timeZone: string) => Date };

const pad = (n: number) => String(n).padStart(2, "0");
const dayOf = (w: { year: number; month: number; day: number }) => new Date(w.year, w.month - 1, w.day); // calendar cell (local)

/** "End of today" etc. for an end date, in the seller's zone. */
export const END_PRESETS: DateTimePreset[] = [
  { label: "End of today", at: (now, tz) => endOfDay(zonedParts(now, tz), tz) },
  { label: "In 3 days", at: (now, tz) => endOfDay(zonedParts(new Date(now.getTime() + 3 * 86_400_000), tz), tz) },
  { label: "In 1 week", at: (now, tz) => endOfDay(zonedParts(new Date(now.getTime() + 7 * 86_400_000), tz), tz) },
  {
    label: "End of month",
    at: (now, tz) => {
      const p = zonedParts(now, tz);
      return endOfDay({ year: p.year, month: p.month, day: new Date(Date.UTC(p.year, p.month, 0)).getUTCDate() }, tz);
    },
  },
];

function endOfDay(d: { year: number; month: number; day: number }, tz: string) {
  return zonedTimeToUtc({ year: d.year, month: d.month, day: d.day, hour: 23, minute: 59 }, tz);
}

/**
 * Date + time field for deal start/end. The whole field opens the picker (not a tiny icon):
 * calendar (react-day-picker) + time (15-minute steps, typeable), Clear, optional presets.
 * Values are ISO instants; the picker shows and edits them as wall-clock time in `timeZone`
 * (the seller's), formatted in their locale. Popover on desktop, bottom sheet on phones.
 */
export function DateTimePicker({
  id: idProp,
  label,
  value,
  onChange,
  timeZone,
  defaultTime = { hour: 9, minute: 0 },
  notBefore,
  notAfter,
  presets,
  fixedTime,
  note,
  clearable = true,
  placeholder = "Pick a date and time",
  invalid,
  describedBy,
  ref,
}: {
  id?: string;
  label: string;
  value: string;
  onChange: (iso: string) => void;
  timeZone: string;
  defaultTime?: { hour: number; minute: number };
  /** Days before this instant's date (in the zone) can't be picked. */
  notBefore?: Date | null;
  /** Days after this instant's date can't be picked. */
  notAfter?: Date | null;
  presets?: DateTimePreset[];
  /** Date-only: every pick gets this time (no time field). */
  fixedTime?: { hour: number; minute: number };
  /** Footer note; defaults to "Times are in <zone>." Also appended to the shown value when fixedTime is set. */
  note?: { footer: string; suffix: string };
  /** Show the Clear button (off for required fields). */
  clearable?: boolean;
  placeholder?: string;
  invalid?: boolean;
  describedBy?: string;
  ref?: Ref<HTMLButtonElement>;
}) {
  const auto = useId();
  const id = idProp ?? auto;
  const [open, setOpen] = useState(false);
  const firstFocus = useRef<HTMLDivElement>(null);
  const current = value ? new Date(value) : null;
  const valid = current && !Number.isNaN(current.getTime()) ? current : null;
  const wall: WallClock | null = valid ? zonedParts(valid, timeZone) : null;
  const [month, setMonth] = useState<Date>(() => dayOf(wall ?? zonedParts(new Date(), timeZone)));

  const display = valid
    ? new Intl.DateTimeFormat(undefined, {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone,
      }).format(valid) + (note ? ` ${note.suffix}` : "")
    : null;

  const emit = (w: WallClock) =>
    onChange(zonedTimeToUtc(fixedTime ? { ...w, ...fixedTime } : w, timeZone).toISOString());
  const minDay = notBefore ? dayOf(zonedParts(notBefore, timeZone)) : undefined;
  const maxDay = notAfter ? dayOf(zonedParts(notAfter, timeZone)) : undefined;
  const disabled = [...(minDay ? [{ before: minDay }] : []), ...(maxDay ? [{ after: maxDay }] : [])];

  const trigger = (
    <button
      ref={ref}
      type="button"
      id={id}
      aria-labelledby={`${id}-name ${id}-value`}
      aria-describedby={describedBy}
      data-invalid={invalid || undefined}
      className="flex h-10 w-full items-center gap-2 rounded-lg border border-input bg-card px-3 text-left text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40 data-[invalid]:border-destructive md:text-sm"
    >
      <span hidden id={`${id}-name`}>
        {label}
      </span>
      <CalendarDays className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span id={`${id}-value`} className={cn("w-0 min-w-0 flex-1 truncate", !display && "text-muted-foreground")}>
        {display ?? placeholder}
      </span>
    </button>
  );

  return (
    <PickerPanel
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setMonth(dayOf(wall ?? zonedParts(new Date(), timeZone)));
      }}
      trigger={trigger}
      title={label}
      onOpen={() =>
        firstFocus.current
          ?.querySelector<HTMLElement>(
            "button[aria-selected='true'], .rdp-today button, .rdp-day_button:not([disabled])",
          )
          ?.focus({ preventScroll: true })
      }
      className="sm:w-auto"
    >
      <div className="flex max-h-[min(85dvh,var(--radix-popover-content-available-height,85dvh))] flex-col gap-3 overflow-y-auto p-3">
        {presets?.length ? (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick picks">
            {presets.map((p) => (
              <Button
                key={p.label}
                type="button"
                size="sm"
                variant="outline"
                className="h-8 rounded-full"
                onClick={() => {
                  onChange(p.at(new Date(), timeZone).toISOString());
                  setOpen(false);
                }}
              >
                {p.label}
              </Button>
            ))}
          </div>
        ) : null}
        <div ref={firstFocus} className="self-center">
          <DayPicker
            mode="single"
            month={month}
            onMonthChange={setMonth}
            selected={wall ? dayOf(wall) : undefined}
            disabled={disabled}
            startMonth={minDay ? new Date(minDay.getFullYear(), minDay.getMonth(), 1) : undefined}
            showOutsideDays
            onSelect={(d) => {
              if (!d) return;
              emit({
                year: d.getFullYear(),
                month: d.getMonth() + 1,
                day: d.getDate(),
                hour: wall?.hour ?? defaultTime.hour,
                minute: wall?.minute ?? defaultTime.minute,
              });
            }}
            classNames={{ root: "rdp-root outlert-rdp" }}
          />
        </div>
        <div className="flex flex-wrap items-end gap-3 border-t pt-3">
          {fixedTime ? null : (
            <label className="flex flex-col gap-1 text-sm font-medium" htmlFor={`${id}-time`}>
              Time
              <input
                id={`${id}-time`}
                type="time"
                step={900}
                disabled={!wall}
                // Before a day is picked, show the time it will get rather than an empty "--:--".
                value={`${pad(wall?.hour ?? defaultTime.hour)}:${pad(wall?.minute ?? defaultTime.minute)}`}
                onChange={(e) => {
                  const [h, m] = e.target.value.split(":").map(Number);
                  if (wall && Number.isFinite(h) && Number.isFinite(m)) emit({ ...wall, hour: h!, minute: m! });
                }}
                className="h-10 rounded-lg border border-input bg-background px-3 text-base [color-scheme:light] outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 md:text-sm dark:[color-scheme:dark]"
              />
            </label>
          )}
          <div className="ml-auto flex gap-2">
            {valid && clearable ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  onChange("");
                  setOpen(false);
                }}
              >
                <X aria-hidden /> Clear
              </Button>
            ) : null}
            <Button type="button" onClick={() => setOpen(false)}>
              Done
            </Button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          {note ? note.footer : `Times are in ${timeZone.replace(/_/g, " ")}.`}
        </p>
      </div>
    </PickerPanel>
  );
}
