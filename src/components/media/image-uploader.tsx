"use client";

import { ImagePlus, LoaderCircle, Trash2, Upload } from "lucide-react";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { describeUploadFailure, readJsonError, tooLarge, UPLOAD_MESSAGES, type UploadStep } from "@/lib/media/upload-errors";

type Purpose = "CHANNEL_AVATAR" | "CHANNEL_COVER" | "DEAL_IMAGE";
const LIMITS: Record<Purpose, { maxMb: number; minW: number; minH: number; maxEdge: number; hint: string }> = {
  CHANNEL_AVATAR: { maxMb: 2, minW: 128, minH: 128, maxEdge: 1024, hint: "Square, at least 256×256 px. JPG, PNG or WebP. Large photos are resized for you." },
  CHANNEL_COVER: { maxMb: 4, minW: 1024, minH: 256, maxEdge: 3072, hint: "4:1 banner, at least 2048×512 px recommended. JPG, PNG or WebP. Keep text in the middle." },
  DEAL_IMAGE: { maxMb: 8, minW: 400, minH: 300, maxEdge: 2560, hint: "JPG, PNG or WebP, at least 800×600 px. Landscape works best. Large photos are resized for you." },
};
export const IMAGE_LIMITS = LIMITS;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const TYPES = IMAGE_TYPES;

/** An error whose message is already written for the person uploading. */
export class UploadError extends Error {}

/**
 * Makes a picked photo uploadable. Phone photos are often bigger than our limits
 * (an iPhone JPEG is 3–6 MB at 4032×3024), and Safari can hand us HEIC. Anything
 * the browser can decode is scaled down to the purpose's longest edge and
 * re-encoded (WebP, else JPEG) until it fits. The server re-checks and re-encodes
 * everything anyway; this only avoids pointless rejections.
 */
export async function prepareImage(file: File, purpose: Purpose): Promise<{ file: File; width: number; height: number }> {
  const limits = LIMITS[purpose];
  const maxBytes = limits.maxMb * 1024 * 1024;
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    const heic = /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
    throw new UploadError(heic ? UPLOAD_MESSAGES.heic : TYPES.includes(file.type) ? UPLOAD_MESSAGES.unreadable : UPLOAD_MESSAGES.type);
  }
  try {
    const { width: w, height: h } = bmp;
    if (w < limits.minW || h < limits.minH) throw new UploadError(`That image is too small (${w}×${h}). Use at least ${limits.minW}×${limits.minH} px.`);
    if (TYPES.includes(file.type) && file.size <= maxBytes && Math.max(w, h) <= limits.maxEdge) return { file, width: w, height: h };
    let scale = Math.min(1, limits.maxEdge / Math.max(w, h));
    let quality = 0.9;
    for (let attempt = 0; attempt < 8; attempt++) {
      const tw = Math.round(w * scale);
      const th = Math.round(h * scale);
      if (tw < limits.minW || th < limits.minH) break;
      const blob = await encode(bmp, tw, th, quality);
      if (blob.size <= maxBytes) {
        const ext = blob.type === "image/webp" ? "webp" : "jpg";
        return { file: new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "photo"}.${ext}`, { type: blob.type }), width: tw, height: th };
      }
      if (quality > 0.72) quality -= 0.08;
      else scale *= 0.8;
    }
    throw new UploadError(tooLarge(limits.maxMb));
  } finally {
    bmp.close();
  }
}

async function encode(bmp: ImageBitmap, w: number, h: number, quality: number): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new UploadError(UPLOAD_MESSAGES.unreadable);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, 0, 0, w, h);
  const toBlob = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  const webp = await toBlob("image/webp");
  if (webp?.type === "image/webp") return webp;
  // Browsers that can't encode WebP fall back to PNG; use JPEG instead (no alpha, so paint white behind).
  ctx.globalCompositeOperation = "destination-over";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  const jpeg = await toBlob("image/jpeg");
  if (!jpeg) throw new UploadError(UPLOAD_MESSAGES.unreadable);
  return jpeg;
}

function fail(step: UploadStep, status: number, body: { code?: string; message?: string } = {}, crossOrigin = false): never {
  throw new UploadError(describeUploadFailure({ step, status, ...body, crossOrigin, online: typeof navigator === "undefined" ? undefined : navigator.onLine }));
}

/**
 * sign → PUT straight to storage (with progress) → complete. Returns the processed asset.
 * Every failure becomes an UploadError with the real reason (size, type, storage unavailable, CORS…).
 */
export async function uploadImage(file: File, purpose: Purpose | "VERIFICATION_DOC", onProgress: (p: number) => void) {
  const signRes = await fetch("/api/uploads/sign", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ purpose, contentType: file.type, contentLength: file.size }) }).catch(() => null);
  if (!signRes) fail("sign", 0);
  if (!signRes.ok) fail("sign", signRes.status, await readJsonError(signRes));
  const signed = (await signRes.json().catch(() => ({}))) as { assetId?: string; upload?: { url: string; method: string; headers: Record<string, string> } };
  if (!signed.assetId || !signed.upload) fail("sign", 500);
  const upload = signed.upload;
  const crossOrigin = /^https?:\/\//i.test(upload.url) && new URL(upload.url).origin !== location.origin;

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(upload.method, upload.url);
    for (const [k, v] of Object.entries(upload.headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 90));
    const settle = (status: number) => {
      if (status >= 200 && status < 300) return resolve();
      let body: { code?: string; message?: string } = {};
      try {
        const parsed = JSON.parse(xhr.responseText) as { error?: string; message?: string };
        body = { code: parsed.error, message: parsed.message };
      } catch {
        // R2 answers with XML; the status code is enough.
      }
      try {
        fail("put", status, body, crossOrigin);
      } catch (e) {
        reject(e);
      }
    };
    xhr.onload = () => settle(xhr.status);
    xhr.onerror = () => settle(0);
    xhr.ontimeout = () => settle(0);
    xhr.timeout = 120_000;
    xhr.send(file);
  });

  const done = await fetch(`/api/uploads/${signed.assetId}/complete`, { method: "POST" }).catch(() => null);
  if (!done) fail("complete", 0);
  if (!done.ok) fail("complete", done.status, await readJsonError(done));
  const result = (await done.json().catch(() => ({}))) as { assetId?: string; urls?: Record<string, string> };
  if (!result.assetId) fail("complete", 500);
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

  async function handle(picked: File | undefined) {
    if (!picked || busy) return;
    let file: File;
    try {
      file = (await prepareImage(picked, purpose)).file;
    } catch (e) {
      if (input.current) input.current.value = "";
      return void toast.error(e instanceof UploadError ? e.message : UPLOAD_MESSAGES.unreadable);
    }
    const local = URL.createObjectURL(file);
    const previous = preview;
    setPreview(local);
    setProgress(0);
    try {
      const { assetId } = await uploadImage(file, purpose, setProgress);
      const r = await onSave(assetId);
      if (!r.ok) throw new UploadError(r.message ?? "Couldn't save the image.");
      setPreview(r.url ?? local);
      toast.success(`${label} updated`);
    } catch (e) {
      setPreview(previous);
      toast.error(e instanceof UploadError ? e.message : UPLOAD_MESSAGES.serverError);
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
          <input ref={input} id={id} type="file" accept={TYPES.join(",")} className="sr-only" onChange={(e) => void handle(e.target.files?.[0])} aria-label={`Choose a ${label.toLowerCase()} image`} aria-describedby={`${id}-hint`} tabIndex={-1} />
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
