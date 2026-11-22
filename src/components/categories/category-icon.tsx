import {
  AppWindow,
  Baby,
  Bike,
  Car,
  LayoutGrid,
  PawPrint,
  Plane,
  Shirt,
  Smartphone,
  Sofa,
  Sparkles,
  Ticket,
  UtensilsCrossed,
  Wrench,
  type LucideIcon,
  type LucideProps,
} from "lucide-react";

/** Explicit map keeps the bundle small (no dynamic import of every Lucide icon). */
const ICONS: Record<string, LucideIcon> = {
  AppWindow,
  Baby,
  Bike,
  Car,
  PawPrint,
  Plane,
  Shirt,
  Smartphone,
  Sofa,
  Sparkles,
  Ticket,
  UtensilsCrossed,
  Wrench,
};

export function CategoryIcon({ icon, ...props }: { icon: string | null } & Omit<LucideProps, "name">) {
  const Icon = (icon && ICONS[icon]) || LayoutGrid;
  return <Icon aria-hidden {...props} />;
}
