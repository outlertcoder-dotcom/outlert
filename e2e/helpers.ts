import { createHmac, randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { expect, type Page } from "@playwright/test";

/** Must match MAIL_DEV_DIR of the server under test. */
export const MAIL_DIR = process.env.E2E_MAIL_DIR ?? path.resolve(".e2e-mail");

export const uniqueEmail = (tag: string) => `e2e-${tag}-${randomUUID().slice(0, 8)}@example.com`;
export const PASSWORD = "correct horse battery 42";

/** Wait for an email to `to` whose subject matches, and return the first link matching `linkPattern`. */
export async function waitForEmailLink(
  to: string,
  subject: RegExp,
  linkPattern: RegExp,
  timeoutMs = 15_000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const files = (await readdir(MAIL_DIR).catch(() => [])).sort().reverse();
    for (const f of files) {
      const mail = JSON.parse(await readFile(path.join(MAIL_DIR, f), "utf8")) as {
        to: string[];
        subject: string;
        text: string;
      };
      if (mail.to.includes(to) && subject.test(mail.subject)) {
        const m = mail.text.match(linkPattern);
        if (m) return m[0];
      }
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No email to ${to} matching ${subject}`);
}

/** RFC 6238 TOTP (SHA-1, 6 digits, 30 s), for driving 2FA in tests. */
export function totp(secretBase32: string, now = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of secretBase32.replace(/=+$/, "").toUpperCase())
    bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 1000 / 30)));
  const h = createHmac("sha1", key).update(counter).digest();
  const o = h[h.length - 1]! & 0xf;
  const code = ((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).toString().padStart(6, "0");
  return code;
}

/** Full sign-up through the UI, including clicking the verification link. Ends signed in on the dashboard. */
export async function signUpAndVerify(page: Page, opts: { name?: string; email: string; password?: string }) {
  await page.goto("/signup");
  await page.getByLabel("Your name").fill(opts.name ?? "E2E Tester");
  await page.getByLabel("Email").fill(opts.email);
  await page.getByLabel("Password", { exact: true }).fill(opts.password ?? PASSWORD);
  await page.getByRole("checkbox", { name: /I agree/ }).check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
  const link = await waitForEmailLink(
    opts.email,
    /Confirm your email/,
    /http:\/\/localhost:3000\/api\/auth\/verify-email\?\S+/,
  );
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Email confirmed" })).toBeVisible();
  await page.getByRole("link", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

export async function signIn(page: Page, email: string, password = PASSWORD, next?: string) {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/**
 * Picks an option from one of our comboboxes (country, city, category, currency, time zone):
 * opens it by its field label, types `search` and clicks the first option matching `option`.
 */
export async function pickOption(page: Page, label: string, search: string, option: string | RegExp) {
  const esc = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  await page.getByRole("button", { name: new RegExp(`^${esc}\\b`) }).first().click();
  await page.getByRole("combobox", { name: new RegExp(`^Search ${esc}`, "i") }).fill(search);
  await page.getByRole("option", { name: option }).first().click();
}

/** Signs up a verified user and creates a channel through the real UI. Lands on /business/setup. */
export async function createChannelViaUi(page: Page, opts: { handle: string; name: string; email: string; zip?: string }) {
  await signUpAndVerify(page, { email: opts.email, name: "Channel Owner" });
  await page.goto("/business/upgrade");
  await page.waitForLoadState("networkidle");
  await page.getByRole("radio", { name: /Business/ }).click();
  await page.getByLabel("Channel name").fill(opts.name);
  await page.getByLabel("Handle").fill(opts.handle);
  await expect(page.getByText(`@${opts.handle} is available`)).toBeVisible();
  await pickOption(page, "Main category", "Phones", /^Phones & Tablets/);
  await pickOption(page, "City", "Austin", /^Austin\b/); // country defaults to the profile's (US)
  await expect(page.getByLabel("State", { exact: true })).toHaveValue("Texas");
  await page.getByLabel("ZIP code (optional)").fill(opts.zip ?? "78701");
  await page.getByRole("checkbox", { name: /honor my deals/ }).check();
  await page.getByRole("button", { name: "Create my channel" }).click();
  await expect(page.getByRole("heading", { name: `Welcome, @${opts.handle}` })).toBeVisible();
}
