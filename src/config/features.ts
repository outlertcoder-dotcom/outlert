/**
 * Which product surfaces are live. Navigation only links to enabled surfaces,
 * so there are never dead links or placeholder buttons. Each phase flips its own flags.
 */
export const features = {
  /** Phase 3: /login, /signup, account menu, dashboard */
  auth: true,
  /** Phase 4: /search, /deals, deal pages, save/share */
  discovery: true,
  /** Phase 5: /channels, follow, business dashboard */
  channels: true,
} as const;
