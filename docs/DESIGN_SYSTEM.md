# Outlert design system

Tokens live in `src/app/globals.css` (one place; both themes). Contrast of every text/surface pair is unit-tested
(`tests/unit/contrast.test.ts`). Use the names below, not one-off values.

## Identity

- **Mark**: an "O" with a red alert dot ("outlet + alert": a deal just dropped). `LogoMark` / `Logo` in
  `src/components/layout/logo.tsx`. App icons are generated from the same drawing: `node scripts/brand/icons.mjs`.
- **Voice**: plain, local, honest. "38% off", "Ends in 3 days", "Shop Austin Bikeworks deals". Never "sales".

## Colour

| Role                | Token                           | Light            | Dark             | Use                                                         |
| ------------------- | ------------------------------- | ---------------- | ---------------- | ----------------------------------------------------------- |
| Brand               | `primary`                       | `#0f766e` teal   | `#2dd4bf`        | The one main action per view, links, focus ring, selected   |
| Brand soft          | `primary-soft`                  | `#e6f4f1`        | `#0f2e2b`        | Selected nav item, soft buttons                             |
| Deal                | `deal`                          | `#cc0c39` red    | `#ff5c77`        | Discount pill, deadlines — nothing else                     |
| Error               | `destructive`                   | `#cd2b31`        | `#ff6369`        | Errors, destructive actions                                 |
| Verified            | `verified`                      | `#0b68cb` blue   | `#5eb0ef`        | Verified-business tick only (universal signal)              |
| Surfaces            | `background`, `card`, `muted`   | white / `#f2f3f5`| `#0f0f11`…       | Page, panels, quiet fills                                   |
| Photo tile          | `tile`                          | `#f7f8f8`        | `#1c1c1f`        | Behind deal photos (product shown whole, `object-contain`)  |
| Text                | `foreground`, `muted-foreground`| `#14171c`/`#5c6370`|                  | Body / secondary text                                       |

Rules: surfaces stay neutral (never tint them with the brand); red means "deal" or "error", never decoration.

## Type

- **Inter** (`font-sans`) for everything people read: body, labels, card titles, prices.
- **Rethink Sans** (`font-display`) for page and section headings (`h1`, `h2` automatically) and the wordmark.
- Scale (Tailwind names): `text-display` 36 px (hero) · `text-title` 28 px (page `h1` on desktop; 24 px `text-2xl` on
  phones) · `text-heading` 20 px (section `h2`) · `text-subheading` 17 px · `text-price` 26 px · body `text-base`/
  `text-sm` · captions `text-xs`. Numbers in prices use `tabular-nums`.

## Shape and depth

| Thing                                   | Radius               |
| --------------------------------------- | -------------------- |
| Buttons, inputs, selects, pickers       | `rounded-lg` (12 px) |
| Panels, dialogs, cards with a border    | `rounded-xl` (16 px) |
| Photo tiles                             | `rounded-lg`         |
| Discount pill                           | `rounded-sm`         |
| Chips, avatars, the search field        | `rounded-full`       |

Shadows: `shadow-xs` on raised controls (buttons, fields), `shadow-md`+ only for things that float (menus, sheets,
sticky bars). Bordered panels have **no** shadow. Hover on a panel or tile darkens its border
(`hover:border-foreground/25`), never tints it teal.

## Components

- **Button** (`src/components/ui/button.tsx`): `default` (one per view), `secondary` (neutral fill), `outline`,
  `soft`, `ghost`, `link`, `destructive`; sizes `sm` 36 · `default` 40 · `lg` 48. Semibold label, 1 px press.
- **DiscountBadge** (`src/components/deals/discount-badge.tsx`): the only discount label ("38% off"); `sm` on cards,
  `lg` on the deal page. Wording from `offerParts().off`.
- **DealCard**: retail layout (see CLAUDE.md 6k).
- **States**: `EmptyState`, `ErrorState` (`src/components/states`), skeletons next to their components, `sonner` toasts.

## Motion

Short and purposeful: 150 ms colour/press transitions, 200–300 ms sheets and menus (`tw-animate-css`). Everything
respects `prefers-reduced-motion`.
