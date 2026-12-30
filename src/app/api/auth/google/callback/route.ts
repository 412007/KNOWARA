import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { getAuthCookieOptions, issueUserSession } from "@/lib/auth";
import {
  exchangeGoogleCode,
  getGoogleCallbackUrl,
  isGoogleOAuthConfigured,
  upsertGoogleUser,
  verifyGoogleIdentityToken,
} from "@/lib/auth/google";
import { getBackendOrigin, getFrontendOrigin } from "@/lib/origin";

export async function GET(req: NextRequest) {
  const backendOrigin = getBackendOrigin(req);
  const frontendOrigin = getFrontendOrigin(req);

  const cookieStore = await cookies();
  const returnPath =
    cookieStore.get("knowora_google_return")?.value === "/signup"
      ? "/signup"
      : "/login";
  const expectedState = cookieStore.get("knowora_oauth_state")?.value;
  const expectedNonce = cookieStore.get("knowora_oauth_nonce")?.value;

  const clearOAuthCookies = () => {
    const expired = getAuthCookieOptions(0);
    cookieStore.set("knowora_oauth_state", "", expired);
    cookieStore.set("knowora_oauth_nonce", "", expired);
    cookieStore.set("knowora_google_return", "", expired);
  };

  const failRedirect = (reason: string) => {
    const errUrl = new URL(returnPath, frontendOrigin);
    errUrl.searchParams.set("google", reason);
    return NextResponse.redirect(errUrl);
  };

  if (!isGoogleOAuthConfigured()) {
    clearOAuthCookies();
    return failRedirect("not_configured");
  }

  // Handle user cancelling on Google's consent/account selector screen
  const oauthError = req.nextUrl.searchParams.get("error");
  if (oauthError) {
    clearOAuthCookies();
    if (oauthError === "access_denied") {
      return failRedirect("cancelled");
    }
    return failRedirect("provider_error");
  }

  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  clearOAuthCookies();

  if (!code || !state || !expectedState || state !== expectedState) {
    return failRedirect("state_mismatch");
  }

  const callbackUrl = getGoogleCallbackUrl(backendOrigin);

  try {
    const tokenData = await exchangeGoogleCode(code, callbackUrl);
    if (!tokenData.id_token) {
      return failRedirect("token_error");
    }

    const claims = await verifyGoogleIdentityToken(
      tokenData.id_token,
      expectedNonce
    );

    const outcome = await upsertGoogleUser(claims);
    if (outcome.status === "error") {
      return failRedirect(outcome.code);
    }

    await issueUserSession(outcome.user, true);
    return NextResponse.redirect(new URL("/profile", frontendOrigin));
  } catch (err) {
    console.error("[Knowora Google OAuth callback error]", err);
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("GOOGLE_NONCE_MISMATCH")) {
      return failRedirect("nonce_mismatch");
    }
    if (/abort|fetch|network/i.test(msg)) {
      return failRedirect("network_error");
    }
    return failRedirect("callback_failed");
  }
}
