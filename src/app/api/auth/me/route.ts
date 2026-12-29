import { NextResponse } from "next/server";
import { getSessionUser, isGoogleOAuthConfigured } from "@/lib/auth";
import { isAppleOAuthConfigured } from "@/lib/auth/apple";
import { isEmailProviderConfigured } from "@/lib/auth/emailProvider";
import { isSmsProviderConfigured } from "@/lib/auth/smsProvider";

export async function GET() {
  const user = await getSessionUser();
  return NextResponse.json({
    googleOAuthConfigured: isGoogleOAuthConfigured(),
    appleOAuthConfigured: isAppleOAuthConfigured(),
    emailOtpConfigured: isEmailProviderConfigured(),
    smsOtpConfigured: isSmsProviderConfigured(),
    user: user
      ? {
          id: user.id,
          email: user.email,
          emailVerified: user.emailVerified,
          phone: user.phone,
          phoneVerified: user.phoneVerified,
          name: user.name,
          authProvider: user.authProvider,
          isVerified: user.isVerified,
          avatarUrl: user.avatarUrl,
          preferences: user.preferences,
        }
      : null,
  });
}
