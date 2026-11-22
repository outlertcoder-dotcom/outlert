import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap [&_svg]:size-3",
  {
    variants: {
      variant: {
        default: "bg-primary-soft text-primary-soft-foreground",
        deal: "bg-deal text-deal-foreground tabular",
        outline: "border text-foreground",
        muted: "bg-muted text-muted-foreground",
        success: "bg-success/12 text-success",
        // Darkened in light mode so 12px text clears WCAG AA (4.5:1) on the tinted background.
        warning: "bg-warning/12 text-[color-mix(in_oklab,var(--warning)_72%,black)] dark:text-warning",
        destructive: "bg-destructive/12 text-[color-mix(in_oklab,var(--destructive)_78%,black)] dark:text-destructive",
        verified: "bg-verified/12 text-verified",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export function Badge({ className, variant, ...props }: ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />;
}
