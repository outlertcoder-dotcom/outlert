"use client";

import { LoaderCircle, LocateFixed, MapPin, RotateCcw } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { distanceMiles, type LatLng } from "@/lib/geo";

const MAX_PIN_DISTANCE_MI = 62; // keep in sync with src/server/modules/geo/service.ts (≈ 100 km)

const LocationMapInner = dynamic(() => import("./location-map-inner"), {
  ssr: false,
  loading: () => (
    <div className="grid h-72 w-full place-items-center rounded-lg border bg-muted/40 text-sm text-muted-foreground sm:h-80" role="status">
      Loading map…
    </div>
  ),
});

/**
 * "Pin your location": the chosen city centres the map, the seller drags the pin (or nudges it
 * with the arrow keys, or uses the device location). Coordinates are saved as entered; the
 * server rounds them to about 1 km before buyers see anything unless the address is public.
 */
export function LocationPinMap({
  city,
  pin,
  onPinChange,
  error,
}: {
  city: { id: number; name: string; lat: number; lng: number } | null;
  pin: LatLng | null;
  onPinChange: (pin: LatLng | null) => void;
  error?: string;
}) {
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const section = useRef<HTMLDivElement>(null);

  // The setup checklist links to #location: bring the map into view and move focus to it.
  useEffect(() => {
    if (window.location.hash !== "#location") return;
    const t = setTimeout(() => {
      section.current?.scrollIntoView({ block: "center" });
      section.current?.focus({ preventScroll: true });
    }, 300);
    return () => clearTimeout(t);
  }, []);

  const shown = pin ?? (city ? { lat: city.lat, lng: city.lng } : null);
  const far = city && shown ? distanceMiles(shown, city) > MAX_PIN_DISTANCE_MI : false;

  function locateMe() {
    if (!("geolocation" in navigator)) return setNotice("This browser can't share its location. Drag the pin instead.");
    setLocating(true);
    setNotice(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const p = { lat: Number(pos.coords.latitude.toFixed(6)), lng: Number(pos.coords.longitude.toFixed(6)) };
        onPinChange(p);
        if (city && distanceMiles(p, city) > MAX_PIN_DISTANCE_MI) setNotice(`You seem to be more than 100 km from ${city.name}. Choose the city you sell from, then place the pin.`);
        else setNotice("Pin moved to your current location. Drag it if it's not quite right.");
      },
      (err) => {
        setLocating(false);
        setNotice(
          err.code === err.PERMISSION_DENIED
            ? "Location access is blocked for this site. Drag the pin instead, or allow location in your browser settings."
            : "We couldn't get your location. Drag the pin instead.",
        );
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  }

  return (
    <div ref={section} id="location-map" tabIndex={-1} className="flex flex-col gap-3 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring sm:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium">Pin on the map</p>
          <p className="text-xs text-muted-foreground">{city ? "Drag the pin to where buyers find you, or focus it and use the arrow keys." : "Choose your city first, then place the pin."}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={locateMe} disabled={locating || !city}>
            {locating ? <LoaderCircle className="animate-spin" aria-hidden /> : <LocateFixed aria-hidden />} Use my current location
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => onPinChange(null)} disabled={!city || !pin}>
            <RotateCcw aria-hidden /> Reset to city centre
          </Button>
        </div>
      </div>
      {city && shown ? (
        <LocationMapInner pin={shown} centerKey={String(city.id)} onPinChange={onPinChange} label={`Map pin for ${city.name}. Use the arrow keys to move it.`} />
      ) : (
        <div className="grid h-40 place-items-center rounded-lg border border-dashed bg-muted/30 px-4 text-center text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="size-4" aria-hidden /> The map appears once you choose a city.
          </span>
        </div>
      )}
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {shown ? `Pin at ${shown.lat.toFixed(5)}, ${shown.lng.toFixed(5)}${pin ? "" : " (city centre)"}. ` : ""}
        Buyers see an approximate location (about 1 km) unless you show your street address.
      </p>
      {notice ? (
        <p className="text-sm text-muted-foreground" role="status">
          {notice}
        </p>
      ) : null}
      {error || far ? (
        <p id="latitude-error" className="text-sm font-medium text-destructive" role="alert">
          {error ?? `The pin is more than 100 km from ${city?.name}. Move it closer, or choose the right city.`}
        </p>
      ) : null}
    </div>
  );
}
