"use client";

import Image, { type ImageProps } from "next/image";
import { useState, type ReactNode } from "react";

/**
 * next/image that swaps to `fallback` when the file can't be loaded (deleted from storage, bad key,
 * network error), so people never see the browser's broken-image icon.
 */
export function FallbackImage({ fallback, ...props }: ImageProps & { fallback: ReactNode }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback}</>;
  // eslint-disable-next-line jsx-a11y/alt-text -- alt is passed through in props
  return <Image {...props} onError={() => setFailed(true)} />;
}
