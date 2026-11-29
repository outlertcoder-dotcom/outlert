"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo, useRef } from "react";
import { MapContainer, Marker, TileLayer, useMap } from "react-leaflet";
import type { LatLng } from "@/lib/geo";

/**
 * Leaflet map with one draggable pin (loaded client-side only by LocationPinMap).
 * Tiles: NEXT_PUBLIC_MAP_TILE_URL (default OpenStreetMap standard tiles; use a provider key
 * such as MapTiler or Stadia in production, per the OSM tile usage policy).
 */
const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = process.env.NEXT_PUBLIC_MAP_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

// A CSS pin instead of Leaflet's PNG marker (bundlers break its image URLs; this also follows the theme).
const pinIcon = L.divIcon({
  className: "outlert-map-pin",
  html: '<svg viewBox="0 0 24 24" width="36" height="36" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Z" fill="var(--primary)" stroke="white" stroke-width="1.5"/><circle cx="12" cy="9" r="2.6" fill="white"/></svg>',
  iconSize: [36, 36],
  iconAnchor: [18, 34],
});

const STEP = 0.0005; // ≈ 50 m north–south per arrow key press

/** Centres the map when a new city is chosen (remounted via `key`), then only pans to keep the pin visible. */
function Follow({ pin }: { pin: LatLng }) {
  const map = useMap();
  const first = useRef(pin);
  useEffect(() => {
    map.setView([first.current.lat, first.current.lng], Math.max(map.getZoom(), 13), { animate: false });
  }, [map]);
  useEffect(() => {
    map.panInside([pin.lat, pin.lng], { padding: [48, 48] });
  }, [map, pin.lat, pin.lng]);
  return null;
}

/**
 * Keyboard alternative to dragging: arrow keys nudge the focused pin (Shift = 10×) without
 * panning the map. Rendered inside the map after the Marker, so the pin's element exists
 * (react-leaflet mounts map children one render after the map itself).
 */
function PinKeyboard({ marker, pin, onPinChange, label }: { marker: React.RefObject<L.Marker | null>; pin: LatLng; onPinChange: (p: LatLng) => void; label: string }) {
  const pinRef = useRef(pin);
  const change = useRef(onPinChange);
  useEffect(() => {
    pinRef.current = pin;
    change.current = onPinChange;
  });
  useEffect(() => {
    const el = marker.current?.getElement();
    if (!el) return;
    el.setAttribute("role", "button");
    el.setAttribute("aria-label", label);
    const onKey = (e: KeyboardEvent) => {
      const k = e.key;
      if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(k)) return;
      e.preventDefault();
      e.stopPropagation();
      const p = pinRef.current;
      const step = STEP * (e.shiftKey ? 10 : 1);
      const lngStep = step / Math.max(Math.cos((p.lat * Math.PI) / 180), 0.2);
      const lat = Math.max(-85, Math.min(85, p.lat + (k === "ArrowUp" ? step : k === "ArrowDown" ? -step : 0)));
      const lng = p.lng + (k === "ArrowRight" ? lngStep : k === "ArrowLeft" ? -lngStep : 0);
      change.current({ lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) });
    };
    el.addEventListener("keydown", onKey);
    return () => el.removeEventListener("keydown", onKey);
  }, [marker, label]);
  return null;
}

export default function LocationMapInner({ pin, centerKey, onPinChange, label }: { pin: LatLng; centerKey: string; onPinChange: (p: LatLng) => void; label: string }) {
  const marker = useRef<L.Marker>(null);
  const change = useRef(onPinChange);
  useEffect(() => {
    change.current = onPinChange;
  });

  const handlers = useMemo(
    () => ({
      dragend: () => {
        const ll = marker.current?.getLatLng();
        if (ll) change.current({ lat: Number(ll.lat.toFixed(6)), lng: Number(ll.lng.toFixed(6)) });
      },
    }),
    [],
  );

  return (
    <MapContainer center={[pin.lat, pin.lng]} zoom={14} scrollWheelZoom={false} className="h-72 w-full rounded-lg border sm:h-80" attributionControl>
      <TileLayer url={TILE_URL} attribution={ATTRIBUTION} maxZoom={19} />
      <Follow key={centerKey} pin={pin} />
      <Marker ref={marker} position={[pin.lat, pin.lng]} draggable keyboard icon={pinIcon} eventHandlers={handlers} title={label} />
      <PinKeyboard marker={marker} pin={pin} onPinChange={onPinChange} label={label} />
    </MapContainer>
  );
}