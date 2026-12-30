import { randomBytes } from "crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import {
  buildGoogleAuthorizeUrl,
  getGoogleCallbackUrl,
  isGoogleOAuthConfigured,
} from "@/lib/auth/google";
import { getPublicOrigin } from "@/lib/origin";

export async function GET(req: NextRequest) {
  const origin = getPublicOrigin(req);
  const fromParam = req.nextUrl.searchParams.get("from");
  const returnPath = fromParam === "signup" ? "/signup" : "/login";

  if (!isGoogleOAuthConfigured()) {
    const redirectUrl = new URL(returnPath, origin);
    redirectUrl.searchParams.set("google", "not_configured");
    return NextResponse.redirect(redirectUrl);
  }

  const state = randomBytes(24).toString("hex");
  const nonce = randomBytes(24).toString("hex");
  const cookieStore = await cookies();
  const cookieOpts = {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  };

  cookieStore.set("knowora_oauth_state", state, cookieOpts);
  cookieStore.set("knowora_oauth_nonce", nonce, cookieOpts);
  cookieStore.set("knowora_google_return", returnPath, cookieOpts);

  const callbackUrl = getGoogleCallbackUrl(origin);
  const authUrl = buildGoogleAuthorizeUrl({
    redirectUri: callbackUrl,
    state,
    nonce,
  });

  return NextResponse.redirect(authUrl);
}
