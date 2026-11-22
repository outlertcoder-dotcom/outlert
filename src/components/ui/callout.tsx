import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

const STYLES = {
  info: { icon: Info, cls: "border-info/30 bg-info/8 text-foreground [&_svg]:text-info" },
  success: { icon: CheckCircle2, cls: "border-success/30 bg-success/8 text-foreground [&_svg]:text-success" },
  warning: { icon: AlertTriangle, cls: "border-warning/30 bg-warning/8 text-foreground [&_svg]:text-warning" },
  error: { icon: XCircle, cls: "border-destructive/30 bg-destructive/8 text-foreground [&_svg]:text-destructive" },
} as const;

/** Inline message box. `error` uses role="alert" so screen readers announce it. */
export function Callout({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: keyof typeof STYLES;
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const { icon: Icon, cls } = STYLES[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn("flex gap-3 rounded-lg border p-3.5 text-sm", cls, className)}
    >
      <Icon className="mt-0.5 size-4.5 shrink-0" aria-hidden />
      <div className="min-w-0 space-y-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="text-foreground/85">{children}</div>}
      </div>
    </div>
  );
}
