"use client";

import { FileText, LoaderCircle, Trash2, Upload } from "lucide-react";
import { useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { uploadImage } from "@/components/media/image-uploader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { submitVerificationAction } from "@/server/modules/trust/actions";

type Doc = { name: string; assetId?: string; progress: number; error?: string };
const TYPES = ["application/pdf", "image/jpeg", "image/png"];

export function VerificationForm() {
  const [legalName, setLegalName] = useState("");
  const [reg, setReg] = useState("");
  const [docs, setDocs] = useState<Doc[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const id = useId();

  const add = async (files: FileList | null) => {
    for (const file of Array.from(files ?? [])) {
      if (docs.length >= 3) return void toast.error("Add up to 3 documents.");
      if (!TYPES.includes(file.type)) return void toast.error(`${file.name}: use a PDF, JPG or PNG.`);
      if (file.size > 10 * 1024 * 1024) return void toast.error(`${file.name} is over 10 MB.`);
      const name = file.name.slice(0, 80);
      setDocs((d) => [...d, { name, progress: 0 }]);
      try {
        const r = await uploadImage(file, "VERIFICATION_DOC", (p) => setDocs((d) => d.map((x) => (x.name === name && !x.assetId ? { ...x, progress: p } : x))));
        setDocs((d) => d.map((x) => (x.name === name && !x.assetId ? { ...x, assetId: r.assetId, progress: 100 } : x)));
      } catch (e) {
        setDocs((d) => d.map((x) => (x.name === name && !x.assetId ? { ...x, error: (e as Error).message } : x)));
      }
    }
  };
  const ready = docs.filter((d) => d.assetId);

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await submitVerificationAction({ legalName, registrationNumber: reg || undefined, documentIds: ready.map((d) => d.assetId!) });
          if (!r.ok) {
            setErrors(Object.fromEntries(Object.entries(r.fieldErrors ?? {}).map(([k, v]) => [k, v[0] ?? ""])));
            return void toast.error(r.message);
          }
          toast.success("Request sent. We usually reply within 2 business days.");
        });
      }}
    >
      <label className="flex flex-col gap-1.5 text-sm font-medium" htmlFor={`${id}-name`}>
        Legal business name
        <Input id={`${id}-name`} required maxLength={160} value={legalName} onChange={(e) => setLegalName(e.target.value)} autoComplete="organization" aria-invalid={Boolean(errors.legalName)} aria-describedby={`${id}-name-hint`} />
        <span id={`${id}-name-hint`} className="text-xs font-normal text-muted-foreground">{errors.legalName ?? "Exactly as it appears on your registration or tax documents."}</span>
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium" htmlFor={`${id}-reg`}>
        <span>Registration or tax number <span className="font-normal text-muted-foreground">(optional)</span></span>
        <Input id={`${id}-reg`} maxLength={60} value={reg} onChange={(e) => setReg(e.target.value)} autoComplete="off" aria-describedby={`${id}-reg-hint`} />
        <span id={`${id}-reg-hint`} className="text-xs font-normal text-muted-foreground">For example an EIN or state business ID. It&apos;s encrypted and only our verification team can see it.</span>
      </label>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium" id={`${id}-docs`}>Documents</span>
        <p className="text-xs text-muted-foreground">1 to 3 files: a business license, registration certificate, or a utility bill or bank statement in the business&apos;s name. PDF, JPG or PNG, up to 10 MB each. They&apos;re stored privately and deleted 90 days after we decide.</p>
        <ul className="flex flex-col gap-2" aria-labelledby={`${id}-docs`}>
          {docs.map((d, i) => (
            <li key={`${d.name}-${i}`} className="flex items-center gap-3 rounded-lg border p-2.5 text-sm">
              <FileText className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{d.name}</span>
              {d.error ? <span className="text-xs text-destructive">{d.error}</span> : d.assetId ? <span className="text-xs text-success">Uploaded</span> : <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><LoaderCircle className="size-3.5 animate-spin" aria-hidden /> {d.progress}%</span>}
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${d.name}`} onClick={() => setDocs((x) => x.filter((_, j) => j !== i))}>
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
        {docs.length < 3 ? (
          <>
            <input ref={input} type="file" accept=".pdf,image/jpeg,image/png" multiple className="sr-only" id={`${id}-file`} onChange={(e) => (add(e.target.files), (e.target.value = ""))} />
            <Button type="button" variant="outline" className="w-fit" onClick={() => input.current?.click()}>
              <Upload aria-hidden /> Add document
            </Button>
          </>
        ) : null}
        {errors.documents ? <p className="text-sm text-destructive" role="alert">{errors.documents}</p> : null}
      </div>
      <Button type="submit" className="w-fit" disabled={pending || !legalName.trim() || ready.length === 0 || docs.some((d) => !d.assetId && !d.error)}>
        Send for review
      </Button>
    </form>
  );
}
