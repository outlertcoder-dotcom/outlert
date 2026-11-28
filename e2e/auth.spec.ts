import { expect, test } from "@playwright/test";
import { PASSWORD, signIn, signUpAndVerify, totp, uniqueEmail, waitForEmailLink } from "./helpers";

/*
 * Phase 3: authentication and account management, end to end, through the UI.
 * Heavy flows run on the desktop project; layout checks run on both.
 */

test.describe("auth flows", () => {
  test.skip(({ isMobile }) => isMobile, "flows covered on desktop; mobile layout checked separately");

  test("sign up â†’ verify email â†’ welcome notification â†’ sign out â†’ sign in", async ({ page }) => {
    const email = uniqueEmail("signup");
    await signUpAndVerify(page, { name: "Ada Lovelace", email });

    await expect(page.getByRole("heading", { name: "Hi, Ada" })).toBeVisible();
    await expect(page.getByText("You're all set")).toBeVisible();

    // In-app notification bell shows the welcome message.
    await page.getByRole("button", { name: /Notifications, 1 unread/ }).click();
    await expect(page.getByRole("menuitem", { name: /Welcome to Outlert/ })).toBeVisible();
    await page.keyboard.press("Escape");

    // Sign out from the account menu.
    await page.getByRole("button", { name: /Account menu for Ada Lovelace/ }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page.getByRole("link", { name: "Add deal" })).toHaveAttribute("href", "/login?next=%2Fbusiness%2Fdeals%2Fnew");

    await signIn(page, email);
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("sign-up never reveals whether an email is already registered", async ({ page }) => {
    const email = uniqueEmail("dupe");
    await signUpAndVerify(page, { email });
    await page.context().clearCookies();

    await page.goto("/signup");
    await page.getByLabel("Your name").fill("Someone Else");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill("another strong password 9");
    await page.getByRole("checkbox", { name: /I agree/ }).check();
    await page.getByRole("button", { name: "Create account" }).click();
    // Same screen as a brand-new sign-up...
    await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
    // ...and the real owner gets a heads-up email instead.
    await waitForEmailLink(email, /You already have an account on Outlert/, /http:\/\/localhost:3000\/login/);
  });

  test("unverified accounts can't sign in and get a fresh link", async ({ page }) => {
    const email = uniqueEmail("unverified");
    await page.goto("/signup");
    await page.getByLabel("Your name").fill("Not Verified");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("checkbox", { name: /I agree/ }).check();
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();

    await signIn(page, email);
    await expect(page.getByText("Verify your email to continue")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("wrong password shows a generic error and clears the field", async ({ page }) => {
    const email = uniqueEmail("wrongpw");
    await signUpAndVerify(page, { email });
    await page.context().clearCookies();
    await signIn(page, email, "definitely wrong password");
    await expect(page.getByRole("alert").filter({ hasText: "don't match" })).toBeVisible();
    await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
  });

  test("validation errors are announced next to their fields", async ({ page }) => {
    await page.goto("/signup");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("Enter at least 2 characters")).toBeVisible();
    await expect(page.getByText("Enter a valid email address")).toBeVisible();
    await expect(page.getByText("Use at least 10 characters")).toBeVisible();
    await expect(page.getByText("Please accept the Terms and Privacy Policy")).toBeVisible();
    await expect(page.getByLabel("Email")).toHaveAttribute("aria-invalid", "true");
  });

  test("login honors ?next= but blocks open redirects", async ({ page }) => {
    const email = uniqueEmail("next");
    await signUpAndVerify(page, { email });
    await page.context().clearCookies();

    await signIn(page, email, PASSWORD, "/dashboard/settings");
    await expect(page).toHaveURL(/\/dashboard\/settings$/);
    await page.context().clearCookies();

    await signIn(page, email, PASSWORD, "//evil.example.com");
    await expect(page).toHaveURL(/localhost:3000\/dashboard$/);
  });

  test("forgot password â†’ email link â†’ new password â†’ old one stops working", async ({ page }) => {
    const email = uniqueEmail("reset");
    await signUpAndVerify(page, { email });
    await page.context().clearCookies();

    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();

    const link = await waitForEmailLink(
      email,
      /Reset your password/,
      /http:\/\/localhost:3000\/api\/auth\/reset-password\/\S+/,
    );
    await page.goto(link);
    await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
    await page.getByLabel("New password", { exact: true }).fill("brand new password 77");
    await page.getByLabel("Confirm new password").fill("brand new password 77");
    await page.getByRole("button", { name: "Update password" }).click();
    await expect(page.getByText("Password updated")).toBeVisible();

    await signIn(page, email, PASSWORD);
    await expect(page.getByRole("alert").filter({ hasText: "don't match" })).toBeVisible();
    await signIn(page, email, "brand new password 77");
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("forgot password gives the same answer for unknown emails", async ({ page }) => {
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill(uniqueEmail("nobody"));
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByText(/If an account exists for/)).toBeVisible();
  });

  test("invalid reset and verification links show recovery screens", async ({ page }) => {
    await page.goto("/reset-password?error=INVALID_TOKEN");
    await expect(page.getByText("This reset link didn't work")).toBeVisible();
    await page.goto("/auth/verified?error=invalid_token");
    await expect(page.getByRole("heading", { name: "This link didn't work" })).toBeVisible();
    await page.goto("/auth/error?error=account_not_linked");
    await expect(page.getByRole("heading", { name: "Verify your email first" })).toBeVisible();
  });
});

test.describe("account settings", () => {
  test.skip(({ isMobile }) => isMobile, "desktop");

  test("profile, interests and notification preferences persist", async ({ page }) => {
    await signUpAndVerify(page, { email: uniqueEmail("settings") });
    await page.goto("/dashboard/settings");
    await page.waitForLoadState("networkidle"); // let the form hydrate before typing

    await page.getByLabel("Name").fill("Grace Hopper");
    await page.getByLabel("ZIP code").fill("ABC");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Enter a valid postal code for the selected country")).toBeVisible();
    await page.getByLabel("ZIP code").fill("78701");
    await page.getByLabel("Time zone").selectOption("America/Chicago");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Profile saved")).toBeVisible();

    await page.getByRole("button", { name: "Gaming", exact: true }).click();
    await page.getByRole("button", { name: "Travel", exact: true }).click();
    await page.getByRole("button", { name: "Save interests" }).click();
    await expect(page.getByText("Saved 2 interests")).toBeVisible();

    await page.getByRole("switch", { name: "Deals matching your interests: email" }).click();
    await expect(page.getByRole("switch", { name: "Deals matching your interests: email" })).toBeChecked();
    await expect(page.getByText("Preference saved")).toBeVisible(); // server confirmed the save

    await page.reload();
    await expect(page.getByLabel("Name")).toHaveValue("Grace Hopper");
    await expect(page.getByLabel("ZIP code")).toHaveValue("78701");
    await expect(page.getByLabel("Time zone")).toHaveValue("America/Chicago");
    await expect(page.getByRole("button", { name: "Gaming", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("switch", { name: "Deals matching your interests: email" })).toBeChecked();
    // Security alerts can't be turned off in-app.
    await expect(page.getByText("Always").first()).toBeVisible();
  });

  test("notifications inbox: filter and mark read", async ({ page }) => {
    await signUpAndVerify(page, { email: uniqueEmail("inbox") });
    await page.goto("/dashboard/notifications");
    await expect(page.getByText("Welcome to Outlert")).toBeVisible();
    await page.getByRole("tab", { name: /Unread \(1\)/ }).click();
    await expect(page.getByText("Welcome to Outlert")).toBeVisible();
    await page.getByRole("button", { name: "Mark all as read" }).click();
    await expect(page.getByText("No unread notifications")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("tab", { name: "Unread" })).toBeVisible();
  });
});

test.describe("security", () => {
  test.skip(({ isMobile }) => isMobile, "desktop");

  test("change password signs out other devices and sends a security alert", async ({ page, browser }) => {
    const email = uniqueEmail("chpw");
    await signUpAndVerify(page, { email });

    // A second device.
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await signIn(otherPage, email);
    await expect(otherPage).toHaveURL(/\/dashboard$/);

    await page.goto("/dashboard/security");
    await page.getByLabel("Current password").fill(PASSWORD);
    await page.getByLabel("New password", { exact: true }).fill("rotated password 2026");
    await page.getByLabel("Confirm new password").fill("rotated password 2026");
    await page.getByRole("button", { name: "Change password" }).click();
    await expect(page.getByText("Password changed. Other devices were signed out.")).toBeVisible();

    // The other device is signed out on its next request (no cookie-cache grace period).
    await otherPage.goto("/dashboard/security");
    await expect(otherPage).toHaveURL(/\/login/);
    await other.close();

    await page.goto("/dashboard/notifications");
    await expect(page.getByText("Your password was changed")).toBeVisible();
  });

  test("sessions: see devices and sign one out remotely", async ({ page, browser }) => {
    const email = uniqueEmail("sessions");
    await signUpAndVerify(page, { email });
    const other = await browser.newContext({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1",
    });
    const otherPage = await other.newPage();
    await signIn(otherPage, email);
    await expect(otherPage).toHaveURL(/\/dashboard$/);

    await page.goto("/dashboard/security");
    await expect(page.getByText("This device")).toBeVisible();
    await expect(page.getByText("Safari on iPhone")).toBeVisible();
    await page.getByRole("button", { name: "Sign out Safari on iPhone" }).click();
    await expect(page.getByText("Signed out that device")).toBeVisible();

    await otherPage.goto("/dashboard");
    await expect(otherPage).toHaveURL(/\/login/);
    await other.close();

    // The new-device sign-in produced a security alert.
    await page.goto("/dashboard/notifications");
    await expect(page.getByText("New sign-in to your account")).toBeVisible();
  });

  test("two-factor: enable with QR secret, then sign in with TOTP and with a backup code", async ({ page }) => {
    const email = uniqueEmail("2fa");
    await signUpAndVerify(page, { email });
    await page.goto("/dashboard/security");

    await page.getByRole("button", { name: "Turn on" }).click();
    await page.getByRole("alertdialog").getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "Scan this QR code" })).toBeVisible();
    await expect(page.getByAltText("QR code for your authenticator app")).toBeVisible();
    await page.getByText("Can't scan? Enter the key manually").click();
    const secret = (await page.locator("code").first().textContent())!.trim();
    await page.getByLabel("6-digit code").fill(totp(secret));
    await page.getByRole("button", { name: "Verify and turn on" }).click();

    await expect(page.getByRole("heading", { name: "Save your backup codes" })).toBeVisible();
    const codes = await page.getByRole("list", { name: "Backup codes" }).getByRole("listitem").allTextContents();
    expect(codes).toHaveLength(10);
    await page.getByRole("button", { name: "I've saved them" }).click();
    await expect(page.getByText("On", { exact: true })).toBeVisible();

    // Sign in again: password, then TOTP.
    await page.context().clearCookies();
    // Retry: under a busy test run the form can be filled before it hydrates.
    await expect(async () => {
      if (!page.url().includes("/login/two-factor")) await signIn(page, email);
      await expect(page).toHaveURL(/\/login\/two-factor/, { timeout: 8000 });
    }).toPass({ timeout: 40_000 });
    await page.getByLabel("Authentication code").fill("000000");
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: "isn't right" })).toBeVisible();
    await page.getByLabel("Authentication code").fill(totp(secret));
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    // And with a backup code.
    await page.context().clearCookies();
    // Retry: under a busy test run the form can be filled before it hydrates.
    await expect(async () => {
      if (!page.url().includes("/login/two-factor")) await signIn(page, email);
      await expect(page).toHaveURL(/\/login\/two-factor/, { timeout: 8000 });
    }).toPass({ timeout: 40_000 });
    await page.getByRole("button", { name: "Use a backup code instead" }).click();
    await page.getByLabel("Backup code").fill(codes[0]!.trim());
    await page.getByRole("button", { name: "Verify backup code" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.goto("/dashboard/notifications");
    await expect(page.getByText("Two-factor authentication is on")).toBeVisible();
  });

  test("data export downloads only the user's own data, without secrets", async ({ page }) => {
    const email = uniqueEmail("export");
    await signUpAndVerify(page, { email });
    const res = await page.request.get("/api/account/export");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-disposition"]).toMatch(/attachment; filename="outlert-data-/);
    const body = await res.text();
    expect(body).toContain(email);
    expect(body).not.toMatch(/"password"|"token"|"secret"|"backupCodes"/);
  });

  test("delete account requires the email + password, signs out, and frees the email", async ({ page }) => {
    const email = uniqueEmail("delete");
    await signUpAndVerify(page, { email });
    await page.goto("/dashboard/security");
    await page.getByRole("button", { name: "Delete account" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog.getByRole("button", { name: "Delete forever" })).toBeDisabled();
    await dialog.getByLabel(/Type .* to confirm/).fill(email);
    await dialog.getByLabel("Password", { exact: true }).fill("not my password");
    await dialog.getByRole("button", { name: "Delete forever" }).click();
    await expect(dialog.getByText("That password isn't correct")).toBeVisible();
    await dialog.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await dialog.getByRole("button", { name: "Delete forever" }).click();
    await expect(page).toHaveURL(/\/login\?deleted=1/);
    await expect(page.getByText("Your account was deleted")).toBeVisible();

    await signIn(page, email);
    await expect(page.getByRole("alert").filter({ hasText: "don't match" })).toBeVisible();
    // The address is free to register again.
    await signUpAndVerify(page, { email });
  });
});

test.describe("upgrade to a channel", () => {
  test.skip(({ isMobile }) => isMobile, "desktop");

  test("handle availability, validation and creation", async ({ page, browser }) => {
    const handle = `e2e_${Date.now().toString(36)}`;
    await signUpAndVerify(page, { email: uniqueEmail("seller") });
    await page.goto("/business/upgrade");
    await expect(page.getByRole("heading", { name: "Create your channel" })).toBeVisible();

    await page.getByRole("button", { name: "Create my channel" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Choose a category" })).toBeVisible();
    await expect(page.getByText("Please accept the seller guidelines")).toBeVisible();

    await page.getByRole("radio", { name: /Business/ }).click();
    await page.getByLabel("Channel name").fill("E2E Phone Repair");
    await expect(page.getByLabel("Handle")).toHaveValue("e2e_phone_repair");
    await page.getByLabel("Handle").fill("Admin");
    await expect(page.getByText(/3â€“30 characters|is taken/).first()).toBeVisible();
    await page.getByLabel("Handle").fill(handle);
    await expect(page.getByText(`@${handle} is available`)).toBeVisible();
    await page.getByLabel("Main category").selectOption({ label: "Phones & Tablets" });
    await page.getByLabel("City").fill("Austin");
    await page.getByLabel("State").selectOption("TX");
    await page.getByLabel("ZIP code (optional)").fill("78701");
    await page.getByRole("checkbox", { name: /honor my deals/ }).check();
    await page.getByRole("button", { name: "Create my channel" }).click();

    // New owners land on the setup checklist; the upgrade page then shows their channel.
    await expect(page.getByRole("heading", { name: `Welcome, @${handle}` })).toBeVisible();
    await page.goto("/business/upgrade");
    await expect(page.getByText("Business", { exact: true })).toBeVisible();
    await expect(page.getByText("Austin, TX, US")).toBeVisible();

    // Another user sees the handle as taken.
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await signUpAndVerify(otherPage, { email: uniqueEmail("seller2") });
    await otherPage.goto("/business/upgrade");
    await otherPage.waitForLoadState("networkidle");
    await otherPage.getByLabel("Handle").fill(handle.toUpperCase());
    await expect(otherPage.getByText(`@${handle} is taken`)).toBeVisible();
    await other.close();
  });
});

test.describe("auth screens on every device", () => {
  test("login and signup are usable and accessible", async ({ page, isMobile }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Forgot password?" })).toBeVisible();
    // The brand panel is desktop-only.
    await expect(page.getByText("Never miss a deal from the places you love.")).toBeVisible({ visible: !isMobile });
    await page.getByRole("button", { name: "Show password" }).click();
    await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("type", "text");

    await page.goto("/signup");
    await page.getByLabel("Password", { exact: true }).fill("short");
    await expect(page.getByText("Too weak")).toBeVisible();
    await page.getByLabel("Password", { exact: true }).fill("Correct-Horse-Battery-9");
    await expect(page.getByText("Strong")).toBeVisible();
  });

  test("signed-out header offers sign in; protected pages redirect with next", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Add deal" })).toHaveAttribute("href", "/login?next=%2Fbusiness%2Fdeals%2Fnew");
    await page.goto("/dashboard/security");
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard%2Fsecurity/);
  });
});
