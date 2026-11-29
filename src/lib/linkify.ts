/**
 * Splits plain text into text, web-link and email parts so user-written text (channel
 * descriptions) can show clickable links without ever rendering HTML. Only http(s) and
 * mailto links are produced; anything that doesn't parse as a real host stays text.
 */
export type TextPart = { kind: "text"; text: string } | { kind: "url"; text: string; href: string } | { kind: "email"; text: string; href: string };

const LINK_RE = /(\b(?:https?:\/\/|www\.)[^\s<>"]+)|([A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})/gi;
const TRAILING = /[.,:;!?'"’”]+$/;

function trimUrl(raw: string): string {
  let url = raw.replace(TRAILING, "");
  // "(see example.com/x)" → drop the closing parenthesis unless the URL opened one.
  while (url.endsWith(")") && (url.match(/\(/g)?.length ?? 0) < (url.match(/\)/g)?.length ?? 0)) url = url.slice(0, -1).replace(TRAILING, "");
  return url;
}

function safeHref(url: string): string | null {
  try {
    const u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (!u.hostname.includes(".") || u.username || u.password) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function linkifyParts(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  const push = (t: string) => {
    if (!t) return;
    const prev = parts.at(-1);
    if (prev?.kind === "text") prev.text += t;
    else parts.push({ kind: "text", text: t });
  };
  for (const m of text.matchAll(LINK_RE)) {
    const start = m.index ?? 0;
    push(text.slice(last, start));
    if (m[1]) {
      const url = trimUrl(m[1]);
      const href = safeHref(url);
      if (href) parts.push({ kind: "url", text: url, href });
      else push(url);
      last = start + url.length;
    } else {
      parts.push({ kind: "email", text: m[2]!, href: `mailto:${m[2]}` });
      last = start + m[0].length;
    }
  }
  push(text.slice(last));
  return parts;
}
