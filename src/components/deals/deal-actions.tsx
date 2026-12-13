"use client";

import { Check, Copy, LoaderCircle, Mail, MessageCircle, Phone, Share2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatPhone } from "@/lib/phone";
import { revealChannelContactAction } from "@/server/modules/channels/actions";
import { revealContactAction } from "@/server/modules/deals/actions";
import type { ContactInfo } from "@/server/modules/deals/engagement";

function track(type: "SHARE" | "COUPON_COPY", dealId: string, surface = "deal") {
  void fetch("/api/events", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ events: [{ type, dealId, surface }] }), keepalive: true }).catch(() => undefined);
}

export function CouponCode({ dealId, code }: { dealId: string; code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-stretch overflow-hidden rounded-lg border-2 border-dashed border-primary/40 bg-primary-soft/40">
      <code className="flex flex-1 items-center px-3 font-mono text-base font-semibold tracking-wider select-all" aria-label="Coupon code">
        {code}
      </code>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code);
            setCopied(true);
            toast.success("Code copied", { id: "coupon" });
            track("COUPON_COPY", dealId);
            setTimeout(() => setCopied(false), 2000);
          } catch {
            toast.error("Couldn't copy — select the code and copy it manually.");
          }
        }}
        className="inline-flex items-center gap-1.5 border-l-2 border-dashed border-primary/40 px-3.5 text-sm font-semibold text-primary hover:bg-primary-soft"
      >
        {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

export function ShareButton({ dealId, title, url }: { dealId?: string; title: string; url: string }) {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={async () => {
        const shareUrl = new URL(url, location.origin).toString();
        try {
          if (navigator.share) {
            await navigator.share({ title, url: shareUrl });
          } else {
            await navigator.clipboard.writeText(shareUrl);
            toast.success("Link copied", { id: "share" });
          }
          if (dealId) track("SHARE", dealId);
        } catch (e) {
          if ((e as Error).name !== "AbortError") toast.error("Couldn't share this deal.");
        }
      }}
    >
      <Share2 aria-hidden /> Share
    </Button>
  );
}

/** Contact details load on click (not in page HTML) so scrapers can't harvest them. */
export function ContactSeller({ dealId, handle, title, size = "lg", variant = "default" }: { dealId?: string; handle?: string; title: string; size?: "lg" | "default"; variant?: "default" | "outline" }) {
  const [info, setInfo] = useState<ContactInfo | null>(null);
  const [pending, start] = useTransition();
  if (!info) {
    return (
      <Button
        size={size}
        variant={variant}
        className="w-full"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = dealId ? await revealContactAction({ dealId }) : await revealChannelContactAction({ handle });
            if (!r.ok) return void toast.error(r.message);
            setInfo(r.data);
          })
        }
      >
        {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Phone aria-hidden />} Show contact details
      </Button>
    );
  }
  const msg = encodeURIComponent(dealId ? `Hi! I saw your deal on Outlert: "${title}". Is it still available?` : `Hi! I found ${title} on Outlert.`);
  return (
    <div className="grid gap-2" aria-live="polite">
      {info.phone ? (
        <Button asChild size={size} className="w-full justify-start">
          <a href={`tel:${info.phone}`}>
            <Phone aria-hidden /> Call {formatPhone(info.phone)}
          </a>
        </Button>
      ) : null}
      {info.whatsapp ? (
        <Button asChild size={size} variant="outline" className="w-full justify-start">
          <a href={`https://wa.me/${info.whatsapp.replace(/^\+/, "")}?text=${msg}`} target="_blank" rel="noopener noreferrer">
            <MessageCircle aria-hidden /> WhatsApp
          </a>
        </Button>
      ) : null}
      {info.email ? (
        <Button asChild size={size} variant="outline" className="w-full justify-start">
          <a href={`mailto:${info.email}?subject=${encodeURIComponent(title)}&body=${msg}`}>
            <Mail aria-hidden /> {info.email}
          </a>
        </Button>
      ) : null}
      <p className="text-xs text-muted-foreground">Mention Outlert when you contact {info.channelName}.</p>
    </div>
  );
}
