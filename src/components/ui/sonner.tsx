"use client";

import { useTheme } from "next-themes";
import { Toaster as Sonner, type ToasterProps } from "sonner";

export function Toaster(props: ToasterProps) {
  const { theme = "system" } = useTheme();
  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      position="bottom-center"
      richColors
      closeButton
      toastOptions={{ classNames: { toast: "rounded-lg border bg-popover text-popover-foreground shadow-md" } }}
      {...props}
    />
  );
}
