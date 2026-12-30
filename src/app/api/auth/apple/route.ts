import { randomBytes } from "crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import {
  buildAppleAuthorizeUrl,
  isAppleOAuthConfigured,
} from "@/lib/auth/apple";
import { getBackendOrigin, getFrontendOrigin } from "@/lib/origin";

export async function GET(req: NextRequest) {
  const backendOrigin = getBackendOrigin(req);
  const frontendOrigin = getFrontendOrigin(req);

  if (!isAppleOAuthConfigured()) {
    const loginUrl = new URL("/login", frontendOrigin);
    loginUrl.searchParams.set("apple", "not_configured");
    return NextResponse.redirect(loginUrl);
  }

  const state = randomBytes(24).toString("hex");
  const nonce = randomBytes(24).toString("hex");

  const cookieStore = await cookies();
  cookieStore.set("knowora_apple_state", state, {
    httpOnly: true,
    sameSite: "none",
    secure: true,
    path: "/",
    maxAge: 600,
  });
  cookieStore.set("knowora_apple_nonce", nonce, {
    httpOnly: true,
    sameSite: "none",
    secure: true,
    path: "/",
    maxAge: 600,
  });

  const redirectUri = `${backendOrigin.replace(/\/+$/, "")}/api/auth/apple/callback`;
  const url = buildAppleAuthorizeUrl({ redirectUri, state, nonce });
  return NextResponse.redirect(url);
}
