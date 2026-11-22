/**
 * Tiny, dependency-free user-agent summary for the "where you're signed in" list
 * and security alerts. Not used for any security decision.
 */
export type DeviceSummary = { browser: string; os: string; device: "mobile" | "tablet" | "desktop"; label: string };

export function summarizeUserAgent(ua: string | null | undefined): DeviceSummary {
  const s = ua ?? "";
  const browser = /Edg\//.test(s)
    ? "Edge"
    : /OPR\/|Opera/.test(s)
      ? "Opera"
      : /SamsungBrowser/.test(s)
        ? "Samsung Internet"
        : /Firefox\/|FxiOS/.test(s)
          ? "Firefox"
          : /Chrome\/|CriOS/.test(s)
            ? "Chrome"
            : /Safari\//.test(s)
              ? "Safari"
              : "Unknown browser";
  const os = /iPhone|iPod/.test(s)
    ? "iPhone"
    : /iPad/.test(s)
      ? "iPad"
      : /Android/.test(s)
        ? "Android"
        : /Mac OS X|Macintosh/.test(s)
          ? "macOS"
          : /Windows/.test(s)
            ? "Windows"
            : /CrOS/.test(s)
              ? "ChromeOS"
              : /Linux/.test(s)
                ? "Linux"
                : "Unknown OS";
  const device: DeviceSummary["device"] = /iPad|Tablet/.test(s)
    ? "tablet"
    : /Mobi|iPhone|Android.+Mobile/.test(s)
      ? "mobile"
      : "desktop";
  return { browser, os, device, label: `${browser} on ${os}` };
}

/** Show only the network part of an IP: 203.0.113.42 -> 203.0.113.x ; IPv6 -> first 3 groups. */
export function maskIp(ip: string | null | undefined): string | null {
  if (!ip) return null;
  if (ip.includes(".")) return ip.split(".").slice(0, 3).join(".") + ".x";
  if (ip.includes(":")) return ip.split(":").slice(0, 3).join(":") + ":…";
  return null;
}
