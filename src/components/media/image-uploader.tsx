"use client";

import { ImagePlus, LoaderCircle, Trash2, Upload } from "lucide-react";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

type Purpose = "CHANNEL_AVATAR" | "CHANNEL_COVER" | "DEAL_IMAGE";
const LIMITS: Record<Purpose, { maxMb: number; minW: number; minH: number; hint: string }> = {
  CHANNEL_AVATAR: { maxMb: 2, minW: 128, minH: 128, hint: "Square, at least 256×256 px. JPG, PNG or WebP up to 2 MB." },
  CHANNEL_COVER: { maxMb: 4, minW: 1024, minH: 256, hint: "4:1 banner, at least 2048×512 px recommended. JPG, PNG or WebP up to 4 MB. Keep text in the middle." },
  DEAL_IMAGE: { maxMb: 8, minW: 400, minH: 300, hint: "JPG, PNG or WebP up to 8 MB, at least 800×600 px. Landscape works best." },
};
export const IMAGE_LIMITS = LIMITS;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const TYPES = ["image/jpeg", "image/png", "image/webp"];

export async function imageSize(file: File): Promise<{ w: number; h: number } | null> {
  try {
    const bmp = await createImageBitmap(file);
    const out = { w: bmp.width, h: bmp.height };
    bmp.close();
    return out;
  } catch {
    return null;
  }
}

/** sign → PUT straight to storage (with progress) → complete. Returns the processed asset. */
export async function uploadImage(file: File, purpose: Purpose | "VERIFICATION_DOC", onProgress: (p: number) => void) {
  const signRes = await fetch("/api/uploads/sign", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ purpose, contentType: file.type, contentLength: file.size }) });
  const signed = (await signRes.json()) as { assetId?: string; upload?: { url: string; method: string; headers: Record<string, string> }; message?: string };
  if (!signRes.ok || !signed.assetId || !signed.upload) throw new Error(signed.message ?? "Couldn't start the upload.");

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(signed.upload!.method, signed.upload!.url);
    for (const [k, v] of Object.entries(signed.upload!.headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 90));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error("Upload failed. Try again.")));
    xhr.onerror = () => reject(new Error("Network error during upload."));
    xhr.send(file);
  });

  const done = await fetch(`/api/uploads/${signed.assetId}/complete`, { method: "POST" });
  const result = (await done.json()) as { assetId?: string; urls?: Record<string, string>; message?: string };
  if (!done.ok || !result.assetId) throw new Error(result.message ?? "We couldn't process that image.");
  onProgress(100);
  return { assetId: result.assetId, urls: result.urls ?? {} };
}

/**
 * Avatar (round) or cover (4:1) picker with drag & drop, client-side checks
 * (the server re-checks everything) and a live preview.
 */
export function ImageUploader({
  purpose,
  label,
  currentUrl,
  fallback,
  onSave,
  onRemove,
}: {
  purpose: Exclude<Purpose, "DEAL_IMAGE">;
  label: string;
  currentUrl: string | null;
  fallback?: React.ReactNode;
  onSave: (assetId: string) => Promise<{ ok: boolean; message?: string; url?: string | null }>;
  onRemove: () => Promise<{ ok: boolean; message?: string }>;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(currentUrl);
  const [progress, setProgress] = useState<number | null>(null);
  const [drag, setDrag] = useState(false);
  const limits = LIMITS[purpose];
  const busy = progress !== null;
  const isAvatar = purpose === "CHANNEL_AVATAR";

  async function handle(file: File | undefined) {
    if (!file || busy) return;
    if (!TYPES.includes(file.type)) return void toast.error("Use a JPG, PNG or WebP image.");
    if (file.size > limits.maxMb * 1024 * 1024) return void toast.error(`That file is over ${limits.maxMb} MB.`);
    const size = await imageSize(file);
    if (size && (size.w < limits.minW || size.h < limits.minH)) return void toast.error(`That image is too small (${size.w}×${size.h}). Use at least ${limits.minW}×${limits.minH} px.`);
    const local = URL.createObjectURL(file);
    const previous = preview;
    setPreview(local);
    setProgress(0);
    try {
      const { assetId } = await uploadImage(file, purpose, setProgress);
      const r = await onSave(assetId);
      if (!r.ok) throw new Error(r.message ?? "Couldn't save the image.");
      setPreview(r.url ?? local);
      toast.success(`${label} updated`);
    } catch (e) {
      setPreview(previous);
      toast.error((e as Error).message);
    } finally {
      setProgress(null);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className={cn("flex gap-4", isAvatar ? "items-center" : "flex-col")}>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          void handle(e.dataTransfer.files[0]);
        }}
        className={cn(
          "relative grid shrink-0 place-items-center overflow-hidden border-2 border-dashed bg-muted/50 transition-colors",
          isAvatar ? "size-28 rounded-full" : "aspect-[4/1] w-full rounded-xl",
          drag ? "border-primary bg-primary-soft" : "border-border",
        )}
      >
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- blob: previews can't go through next/image
          <img src={preview} alt={`${label} preview`} className="absolute inset-0 size-full object-cover" />
        ) : (
          (fallback ?? <ImagePlus className="size-7 text-muted-foreground" aria-hidden />)
        )}
        {busy ? (
          <div className="absolute inset-0 grid place-items-center bg-background/70 backdrop-blur-sm" role="status" aria-label={`Uploading ${progress}%`}>
            <div className="flex flex-col items-center gap-1.5 text-sm font-medium">
              <LoaderCircle className="size-5 animate-spin" aria-hidden />
              {progress! < 90 ? `${progress}%` : "Processing…"}
            </div>
          </div>
        ) : null}
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <input ref={input} id={id} type="file" accept={TYPES.join(",")} className="sr-only" onChange={(e) => void handle(e.target.files?.[0])} aria-describedby={`${id}-hint`} />
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
            <Upload aria-hidden /> {preview ? `Change ${label.toLowerCase()}` : `Upload ${label.toLowerCase()}`}
          </Button>
          {preview && !busy ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={async () => {
                const r = await onRemove();
                if (!r.ok) return void toast.error(r.message ?? "Couldn't remove it.");
                setPreview(null);
                toast.success(`${label} removed`);
              }}
            >
              <Trash2 aria-hidden /> Remove
            </Button>
          ) : null}
        </div>
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {limits.hint} Or drag a file here.
        </p>
      </div>
    </div>
  );
}
