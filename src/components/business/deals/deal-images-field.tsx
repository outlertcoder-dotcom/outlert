"use client";

import { ArrowLeft, ArrowRight, Camera, ImagePlus, LoaderCircle, Star, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { IMAGE_LIMITS, IMAGE_TYPES, prepareImage, UploadError, uploadImage } from "@/components/media/image-uploader";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { MAX_DEAL_IMAGES } from "@/lib/validation/deal";

export type DealImageValue = { assetId: string; alt: string };
type Uploading = { key: string; name: string; progress: number; preview: string };

/**
 * Up to 10 photos: upload several at once, reorder (first = cover), add
 * descriptions for screen readers, remove. Keyboard-friendly move buttons
 * instead of drag-only reordering.
 */
export function DealImagesField({ value, onChange, previews, onPreview, error }: { value: DealImageValue[]; onChange: (v: DealImageValue[]) => void; previews: Record<string, string | null>; onPreview: (assetId: string, url: string) => void; error?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<Uploading[]>([]);
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);
  const limits = IMAGE_LIMITS.DEAL_IMAGE;
  const room = MAX_DEAL_IMAGES - value.length - uploading.length;

  async function addFiles(files: File[]) {
    if (files.length > room) toast.error(`You can add ${room} more photo${room === 1 ? "" : "s"}.`);
    for (const picked of files.slice(0, Math.max(0, room))) {
      let file: File;
      try {
        file = (await prepareImage(picked, "DEAL_IMAGE")).file;
      } catch (e) {
        toast.error(`${picked.name}: ${e instanceof UploadError ? e.message : "We couldn't read that image."}`);
        continue;
      }
      const key = `${picked.name}-${Date.now()}-${Math.random()}`;
      const preview = URL.createObjectURL(file);
      setUploading((u) => [...u, { key, name: picked.name, progress: 0, preview }]);
      try {
        const r = await uploadImage(file, "DEAL_IMAGE", (p) => setUploading((u) => u.map((x) => (x.key === key ? { ...x, progress: p } : x))));
        onPreview(r.assetId, r.urls.card ?? preview);
        const next = [...valueRef.current, { assetId: r.assetId, alt: "" }];
        valueRef.current = next;
        onChange(next);
      } catch (e) {
        toast.error(`${picked.name}: ${e instanceof UploadError ? e.message : "Upload failed. Try again."}`);
      } finally {
        setUploading((u) => u.filter((x) => x.key !== key));
      }
    }
  }

  const move = (i: number, d: -1 | 1) => {
    const next = [...value];
    const [item] = next.splice(i, 1);
    if (item) next.splice(i + d, 0, item);
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-3">
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label="Deal photos">
        {value.map((img, i) => (
          <li key={img.assetId} className={cn("flex flex-col gap-1.5 rounded-lg border bg-card p-1.5", i === 0 && "ring-2 ring-primary")}>
            <div className="relative aspect-[4/3] overflow-hidden rounded-md bg-muted">
              {previews[img.assetId] ? (
                // eslint-disable-next-line @next/next/no-img-element -- processed WebP or local blob preview
                <img src={previews[img.assetId]!} alt={img.alt || `Photo ${i + 1}`} className="size-full object-cover" />
              ) : null}
              {i === 0 ? (
                <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-1 rounded bg-primary px-1.5 py-0.5 text-[11px] font-semibold text-primary-foreground">
                  <Star className="size-3" aria-hidden /> Cover
                </span>
              ) : null}
              <button type="button" onClick={() => onChange(value.filter((v) => v.assetId !== img.assetId))} className="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-full bg-background/90 shadow-sm hover:bg-background" aria-label={`Remove photo ${i + 1}`}>
                <X className="size-4" aria-hidden />
              </button>
            </div>
            <input
              value={img.alt}
              onChange={(e) => onChange(value.map((v) => (v.assetId === img.assetId ? { ...v, alt: e.target.value.slice(0, 200) } : v)))}
              placeholder="Describe the photo"
              aria-label={`Description for photo ${i + 1}`}
              className="h-8 rounded-md border bg-background px-2 text-xs"
            />
            <div className="flex justify-between">
              <Button type="button" variant="ghost" size="sm" className="h-7 px-2" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move photo ${i + 1} earlier`}>
                <ArrowLeft aria-hidden />
              </Button>
              <Button type="button" variant="ghost" size="sm" className="h-7 px-2" disabled={i === value.length - 1} onClick={() => move(i, 1)} aria-label={`Move photo ${i + 1} later`}>
                <ArrowRight aria-hidden />
              </Button>
            </div>
          </li>
        ))}
        {uploading.map((u) => (
          <li key={u.key} className="flex flex-col gap-1.5 rounded-lg border border-dashed p-1.5">
            <div className="relative aspect-[4/3] overflow-hidden rounded-md bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element -- blob preview */}
              <img src={u.preview} alt="" className="size-full object-cover opacity-50" />
              <div className="absolute inset-0 grid place-items-center text-sm font-medium" role="status" aria-label={`Uploading ${u.name}`}>
                <span className="flex items-center gap-1.5 rounded bg-background/90 px-2 py-1">
                  <LoaderCircle className="size-4 animate-spin" aria-hidden />
                  {u.progress < 90 ? `${u.progress}%` : "Processing…"}
                </span>
              </div>
            </div>
          </li>
        ))}
        {room > 0 ? (
          <li>
            <button
              type="button"
              onClick={() => input.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void addFiles([...e.dataTransfer.files]);
              }}
              className={cn("flex aspect-[4/3] w-full flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed text-sm text-muted-foreground transition-colors hover:border-primary hover:text-primary", error && "border-destructive")}
            >
              <ImagePlus className="size-6" aria-hidden />
              Add photos
              <span className="text-xs">{value.length}/{MAX_DEAL_IMAGES}</span>
            </button>
          </li>
        ) : null}
      </ul>
      <input ref={input} type="file" accept={IMAGE_TYPES.join(",")} multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => {
        void addFiles([...(e.target.files ?? [])]);
        e.target.value = "";
      }} />
      {/* Phones and tablets: open the rear camera directly (one tap instead of picker → camera). */}
      <input ref={camera} type="file" accept={IMAGE_TYPES.join(",")} capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => {
        void addFiles([...(e.target.files ?? [])]);
        e.target.value = "";
      }} />
      {room > 0 ? (
        <Button type="button" variant="outline" size="sm" className="hidden self-start pointer-coarse:inline-flex" onClick={() => camera.current?.click()}>
          <Camera aria-hidden /> Take a photo
        </Button>
      ) : null}
      <p className="text-xs text-muted-foreground">{limits.hint} The first photo is the cover. Show the real item or place, not a logo.</p>
      {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
    </div>
  );
}
