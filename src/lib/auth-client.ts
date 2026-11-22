"use client";

import { lastLoginMethodClient, twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

/** Browser auth client. Talks to /api/auth/* on the same origin. */
export const authClient = createAuthClient({
  plugins: [
    twoFactorClient({
      // Password sign-in on an account with 2FA continues on the code page.
      onTwoFactorRedirect() {
        const next = new URLSearchParams(window.location.search).get("next");
        // Runs outside React (no router available): a full navigation is intended here.
        const url = new URL("/login/two-factor", window.location.origin);
        if (next) url.searchParams.set("next", next);
        window.location.assign(url.toString());
      },
    }),
    lastLoginMethodClient(),
  ],
});

export const { useSession, signIn, signUp, signOut } = authClient;
