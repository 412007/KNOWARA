import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { issueUserSession } from "@/lib/auth";
import {
  exchangeAppleCode,
  isAppleOAuthConfigured,
  verifyAppleIdentityToken,
} from "@/lib/auth/apple";
import { prisma } from "@/lib/db";
import { getBackendOrigin, getFrontendOrigin } from "@/lib/origin";

export async function POST(req: NextRequest) {
  const backendOrigin = getBackendOrigin(req);
  const frontendOrigin = getFrontendOrigin(req);
  const loginUrl = new URL("/login", frontendOrigin);

  if (!isAppleOAuthConfigured()) {
    loginUrl.searchParams.set("apple", "not_configured");
    return NextResponse.redirect(loginUrl, 303);
  }

  try {
    const formData = await req.formData();
    const errorParam = formData.get("error")?.toString();
    if (errorParam) {
      loginUrl.searchParams.set("apple", errorParam);
      return NextResponse.redirect(loginUrl, 303);
    }

    const code = formData.get("code")?.toString();
    const formIdToken = formData.get("id_token")?.toString();
    const state = formData.get("state")?.toString();
    const rawUserJson = formData.get("user")?.toString();

    const cookieStore = await cookies();
    const expectedState = cookieStore.get("knowora_apple_state")?.value;
    const expectedNonce = cookieStore.get("knowora_apple_nonce")?.value;
    cookieStore.delete("knowora_apple_state");
    cookieStore.delete("knowora_apple_nonce");

    if (!state || !expectedState || state !== expectedState) {
      loginUrl.searchParams.set("apple", "state_mismatch");
      return NextResponse.redirect(loginUrl, 303);
    }

    const redirectUri = `${backendOrigin.replace(/\/+$/, "")}/api/auth/apple/callback`;
    let idToken = formIdToken;
    if (code && !idToken) {
      const tokens = await exchangeAppleCode(code, redirectUri);
      idToken = tokens.id_token;
    }

    if (!idToken) {
      loginUrl.searchParams.set("apple", "missing_token");
      return NextResponse.redirect(loginUrl, 303);
    }

    const claims = await verifyAppleIdentityToken(idToken, expectedNonce);

    // Parse Apple's first-login name payload if supplied
    let suppliedName: string | undefined;
    if (rawUserJson) {
      try {
        const parsed = JSON.parse(rawUserJson) as {
          name?: { firstName?: string; lastName?: string };
        };
        const full = [parsed.name?.firstName, parsed.name?.lastName]
          .filter(Boolean)
          .join(" ")
          .trim();
        if (full) suppliedName = full;
      } catch {
        // ignore malformed optional user JSON
      }
    }

    // 1. Lookup by Apple subject ID first
    let user = await prisma.user.findUnique({
      where: { appleId: claims.sub },
    });

    // 2. Safe account linking: ONLY link by email if BOTH Apple & existing record have verified emails
    if (!user && claims.email && claims.emailVerified) {
      const byEmail = await prisma.user.findUnique({
        where: { email: claims.email },
      });
      if (byEmail && byEmail.emailVerified) {
        user = await prisma.user.update({
          where: { id: byEmail.id },
          data: {
            appleId: claims.sub,
            isVerified: true,
          },
        });
      } else if (byEmail && !byEmail.emailVerified) {
        // Prevent account pre-hijacking via unverified pre-created email record
        loginUrl.searchParams.set("apple", "email_conflict_unverified");
        return NextResponse.redirect(loginUrl, 303);
      }
    }

    // 3. Create new verified Apple user (supports @privaterelay.appleid.com seamlessly)
    if (!user) {
      const fallbackName =
        suppliedName ||
        (claims.email && !claims.isPrivateEmail
          ? claims.email.split("@")[0]
          : "Apple User");

      user = await prisma.user.create({
        data: {
          appleId: claims.sub,
          email: claims.email ?? null,
          emailVerified: Boolean(claims.email && claims.emailVerified),
          name: fallbackName,
          authProvider: "apple",
          isVerified: true,
          preferences: {
            create: {
              defaultMode: "detailed",
              readingLevel: "simple",
              theme: "system",
              favoriteCategories: "[]",
            },
          },
        },
      });
    }

    await issueUserSession(user, true);
    return NextResponse.redirect(new URL("/profile", frontendOrigin), 303);
  } catch (err) {
    console.error("[Knowora /api/auth/apple/callback error]", err);
    loginUrl.searchParams.set("apple", "verification_failed");
    return NextResponse.redirect(loginUrl, 303);
  }
}
