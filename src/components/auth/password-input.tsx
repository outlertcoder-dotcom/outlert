"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import { passwordStrength } from "@/lib/validation/common";

/** Password field with show/hide toggle and optional live strength meter. */
export function PasswordInput({
  showStrength = false,
  className,
  value,
  ...props
}: ComponentProps<"input"> & { showStrength?: boolean; value?: string }) {
  const [visible, setVisible] = useState(false);
  const strength = passwordStrength(value ?? "");
  const colors = ["bg-destructive", "bg-destructive", "bg-warning", "bg-success", "bg-success"];
  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Input type={visible ? "text" : "password"} className={cn("pr-11", className)} value={value} {...props} />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="absolute top-1/2 right-1 flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
        >
          {visible ? <EyeOff className="size-4.5" /> : <Eye className="size-4.5" />}
        </button>
      </div>
      {showStrength && value ? (
        <div className="flex items-center gap-3" aria-live="polite">
          <div className="flex flex-1 gap-1" aria-hidden>
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className={cn(
                  "h-1.5 flex-1 rounded-full transition-colors",
                  i < strength.score ? colors[strength.score] : "bg-muted",
                )}
              />
            ))}
          </div>
          <span className="w-16 text-right text-xs text-muted-foreground">{strength.label}</span>
        </div>
      ) : null}
    </div>
  );
}
