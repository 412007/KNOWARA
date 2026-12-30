import { randomBytes } from "crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { getAuthCookieOptions } from "@/lib/auth";
import {
  buildGoogleAuthorizeUrl,
  getGoogleCallbackUrl,
  isGoogleOAuthConfigured,
} from "@/lib/auth/google";
import { getBackendOrigin, getFrontendOrigin } from "@/lib/origin";

export async function GET(req: NextRequest) {
  const backendOrigin = getBackendOrigin(req);
  const frontendOrigin = getFrontendOrigin(req);
  const fromParam = req.nextUrl.searchParams.get("from");
  const returnPath = fromParam === "signup" ? "/signup" : "/login";

  if (!isGoogleOAuthConfigured()) {
    const redirectUrl = new URL(returnPath, frontendOrigin);
    redirectUrl.searchParams.set("google", "not_configured");
    return NextResponse.redirect(redirectUrl);
  }

  const state = randomBytes(24).toString("hex");
  const nonce = randomBytes(24).toString("hex");
  const cookieStore = await cookies();
  const cookieOpts = getAuthCookieOptions(600);

  cookieStore.set("knowora_oauth_state", state, cookieOpts);
  cookieStore.set("knowora_oauth_nonce", nonce, cookieOpts);
  cookieStore.set("knowora_google_return", returnPath, cookieOpts);

  const callbackUrl = getGoogleCallbackUrl(backendOrigin);
  const authUrl = buildGoogleAuthorizeUrl({
    redirectUri: callbackUrl,
    state,
    nonce,
  });

  return NextResponse.redirect(authUrl);
}
