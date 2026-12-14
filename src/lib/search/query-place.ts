import { US_STATES } from "@/lib/geo";

/**
 * Splits a search like "pizza in austin", "dentist austin tx", "bikes 78704" or "deals near Denver, CO"
 * into the words to match and a place to look up. Pure: the server decides whether the place exists.
 *
 * - `zip`: a US ZIP code found anywhere in the query.
 * - `place`: words after "in" / "near" / "around" (strong), or the last one to three words (weak: only
 *   used when they are a well-known city, so "iphone case" never becomes a place).
 * - `stateCode`: a US state written as code or name right after the place ("austin tx", "portland, oregon"),
 *   or on its own ("deals in texas").
 */
export type QueryPlace = {
  text: string;
  zip: string | null;
  place: { name: string; stateCode: string | null; strong: boolean; text: string }[];
  stateOnly: { code: string; text: string } | null;
};

const STOP = new Set([
  "deal",
  "deals",
  "offer",
  "offers",
  "sale",
  "sales",
  "discount",
  "discounts",
  "near",
  "in",
  "around",
  "me",
  "best",
]);
const byName = new Map(US_STATES.map(([code, name]) => [name.toLowerCase(), code]));
const codes = new Set(US_STATES.map(([code]) => code));

/** State codes that are also everyday words: only count when typed in capitals ("Portland OR", not "pizza or"). */
const AMBIGUOUS = new Set([
  "IN",
  "OR",
  "ME",
  "OK",
  "HI",
  "OH",
  "DE",
  "LA",
  "PA",
  "MA",
  "CO",
  "ID",
  "AL",
  "MS",
  "MD",
  "AS",
]);

/** "tx" / "texas" / "new york" → state code. */
export function stateCodeOf(words: string): string | null {
  const raw = words.trim();
  const w = raw.toLowerCase();
  if (byName.has(w)) return byName.get(w)!;
  const up = w.toUpperCase();
  if (w.length !== 2 || !codes.has(up)) return null;
  return AMBIGUOUS.has(up) && raw !== up ? null : up;
}

/** "near me" etc. mean "where I am", not a place name. */
const HERE = new Set(["me", "here", "you", "my area", "my location"]);

const tidy = (s: string) => s.replace(/\s+/g, " ").trim();
const meaningful = (s: string) =>
  tidy(
    s
      .split(" ")
      .filter((w) => !STOP.has(w.toLowerCase()))
      .join(" "),
  );

export function parseQueryPlace(raw: string): QueryPlace {
  let q = tidy(raw.replace(/[“”"]/g, " "));
  let zip: string | null = null;
  const z = /\b(\d{5})(?:-\d{4})?\b/.exec(q);
  if (z) {
    zip = z[1]!;
    q = tidy(q.replace(z[0], " "));
  }
  const out: QueryPlace = {
    text: meaningful(q.replace(/\b(in|near|around)\s*$/i, "")),
    zip,
    place: [],
    stateOnly: null,
  };
  if (zip) return out;

  // Strong: "... in <place>" / "near <place>".
  const strong = /^(.*?)(?:^|\s)(?:in|near|around)\s+(.+)$/i.exec(q);
  if (strong) {
    const before = strong[1] ?? "";
    const where = tidy(strong[2]!.replace(/,/g, " "));
    if (HERE.has(where.toLowerCase())) return { ...out, text: meaningful(before) };
    const st = stateCodeOf(where);
    if (st) return { ...out, text: meaningful(before), stateOnly: { code: st, text: meaningful(before) } };
    const split = splitState(where);
    out.place.push({ name: split.name, stateCode: split.stateCode, strong: true, text: meaningful(before) });
    return out;
  }

  // Weak: trailing words, optionally ending with a state ("austin tx", "portland, oregon").
  const comma = q.split(",");
  const words = tidy(q.replace(/,/g, " ")).split(" ");
  const whole = stateCodeOf(words.join(" "));
  if (whole) return { ...out, text: "", stateOnly: { code: whole, text: "" } };
  for (let n = Math.min(4, words.length); n >= 1; n--) {
    const tail = words.slice(words.length - n).join(" ");
    const head = words.slice(0, words.length - n).join(" ");
    const split = splitState(tail);
    // Skip bare states ("tx") and anything with filler words ("best deals"): no city is called that.
    if (!split.name || stateCodeOf(tail) || split.name.split(" ").some((w) => STOP.has(w.toLowerCase()))) continue;
    // A comma right before the place is a strong hint ("pizza, austin tx").
    const afterComma =
      comma.length > 1 && tidy(comma.slice(-1)[0]!.replace(/,/g, " ")).toLowerCase() === tail.toLowerCase();
    out.place.push({ name: split.name, stateCode: split.stateCode, strong: afterComma, text: meaningful(head) });
  }
  // A trailing state on its own ("bikes texas", "pizza tx").
  for (let n = Math.min(2, words.length - 1); n >= 1; n--) {
    const st = stateCodeOf(words.slice(words.length - n).join(" "));
    if (st) {
      out.stateOnly = { code: st, text: meaningful(words.slice(0, words.length - n).join(" ")) };
      break;
    }
  }
  return out;
}

/** "austin tx" → { name: "austin", stateCode: "TX" }; "new york" stays a name (it is also a city). */
function splitState(s: string): { name: string; stateCode: string | null } {
  const words = tidy(s).split(" ");
  for (const n of [2, 1]) {
    if (words.length <= n) continue;
    const st = stateCodeOf(words.slice(words.length - n).join(" "));
    if (st) return { name: words.slice(0, words.length - n).join(" "), stateCode: st };
  }
  return { name: tidy(s), stateCode: null };
}
