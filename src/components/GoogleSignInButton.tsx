"use client";

import React from "react";
import { apiUrl } from "@/lib/apiClient";

export function formatGoogleAuthError(code: string | null): string | null {
  if (!code) return null;
  switch (code) {
    case "not_configured":
      return "Google Sign-In is not configured yet. Add GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_CALLBACK_URL to your .env file and restart the server.";
    case "cancelled":
      return "Google sign-in was cancelled. Select an account or use Email / Phone instead.";
    case "state_mismatch":
    case "nonce_mismatch":
      return "Your authentication session expired or was invalid. Please try Continue with Google again.";
    case "email_unverified":
      return "Your Google account email is not verified. Verify it in Google before signing in.";
    case "email_conflict_unverified":
      return "An unverified Knowora email account already exists for this address. Verify that account via OTP first before linking Google.";
    case "token_error":
    case "userinfo_error":
      return "Google rejected or did not return valid identity credentials. Please try again.";
    case "network_error":
      return "Network error while contacting Google authentication servers. Please try again.";
    default:
      return "Google Sign-In could not complete. Please try again.";
  }
}

export function GoogleSignInButton({
  from,
  label = "Continue with Google",
}: {
  from: "login" | "signup";
  label?: string;
}) {
  return (
    <a
      href={apiUrl(`/api/auth/google?from=${from}`)}
      className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-slate-300 dark:border-slate-700 bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800 py-2.5 px-4 text-sm font-semibold text-slate-800 dark:text-slate-100 shadow-xs transition"
    >
      <svg
        className="h-4 w-4 shrink-0"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path
          fill="#4285F4"
          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
        />
        <path
          fill="#FBBC05"
          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
        />
      </svg>
      <span>{label}</span>
    </a>
  );
}
