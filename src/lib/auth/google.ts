import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { normalizeEmail } from "./crypto";
import { prisma } from "../db";

const GOOGLE_JWKS = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs")
);

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
}

export function getGoogleCallbackUrl(origin: string): string {
  const configured = process.env.GOOGLE_CALLBACK_URL?.trim();
  if (configured) return configured;
  return `${origin.replace(/\/+$/, "")}/api/auth/google/callback`;
}

export function buildGoogleAuthorizeUrl(params: {
  redirectUri: string;
  state: string;
  nonce: string;
}): string {
  const query = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
    redirect_uri: params.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state: params.state,
    nonce: params.nonce,
    prompt: "select_account",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${query.toString()}`;
}

export interface GoogleTokenExchangeResult {
  access_token?: string;
  id_token?: string;
  error?: string;
  error_description?: string;
}

export async function exchangeGoogleCode(
  code: string,
  redirectUri: string
): Promise<GoogleTokenExchangeResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
        client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });
    const data = (await res.json()) as GoogleTokenExchangeResult;
    if (!res.ok) {
      throw new Error(
        data.error_description || data.error || `Token exchange failed (${res.status})`
      );
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export interface VerifiedGoogleClaims {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
  picture: string | null;
}

/**
 * Cryptographically verifies Google's OpenID Connect ID token against Google's
 * public JWKS, issuer, client audience, and anti-replay nonce.
 */
export async function verifyGoogleIdentityToken(
  idToken: string,
  expectedNonce?: string,
  options?: {
    jwks?: JWTVerifyGetKey;
    audience?: string;
  }
): Promise<VerifiedGoogleClaims> {
  const clientId = options?.audience ?? process.env.GOOGLE_CLIENT_ID?.trim();
  if (!clientId) {
    throw new Error("GOOGLE_CLIENT_ID is not configured");
  }

  const { payload } = await jwtVerify(
    idToken,
    options?.jwks ?? GOOGLE_JWKS,
    {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: clientId,
    }
  );

  if (expectedNonce && payload.nonce !== expectedNonce) {
    throw new Error("GOOGLE_NONCE_MISMATCH");
  }
  if (typeof payload.sub !== "string" || !payload.sub) {
    throw new Error("GOOGLE_SUB_MISSING");
  }
  if (typeof payload.email !== "string" || !payload.email) {
    throw new Error("GOOGLE_EMAIL_MISSING");
  }

  const emailVerified =
    payload.email_verified === true || payload.email_verified === "true";
  const email = normalizeEmail(payload.email);
  const name =
    typeof payload.name === "string" && payload.name.trim().length > 0
      ? payload.name.trim()
      : email.split("@")[0];
  const picture =
    typeof payload.picture === "string" && payload.picture.startsWith("http")
      ? payload.picture
      : null;

  return {
    sub: payload.sub,
    email,
    emailVerified,
    name,
    picture,
  };
}

export type GoogleAccountUpsertResult =
  | { status: "ok"; user: NonNullable<Awaited<ReturnType<typeof prisma.user.findUnique>>>; created: boolean }
  | { status: "error"; code: "email_unverified" | "email_conflict_unverified" };

/**
 * Safely creates or links a Knowora user from verified Google OIDC claims.
 * Prevents duplicate accounts and blocks linking onto unverified email accounts.
 */
export async function upsertGoogleUser(
  claims: VerifiedGoogleClaims
): Promise<GoogleAccountUpsertResult> {
  if (!claims.emailVerified) {
    return { status: "error", code: "email_unverified" };
  }

  // 1. Match existing user by stable Google subject ID (`sub`)
  const existingByGoogle = await prisma.user.findUnique({
    where: { googleId: claims.sub },
  });

  if (existingByGoogle) {
    const updated = await prisma.user.update({
      where: { id: existingByGoogle.id },
      data: {
        name: existingByGoogle.name || claims.name,
        avatarUrl: claims.picture || existingByGoogle.avatarUrl,
        emailVerified: true,
        isVerified: true,
      },
    });
    return { status: "ok", user: updated, created: false };
  }

  // 2. Check existing account by verified email for safe account linking
  const existingByEmail = await prisma.user.findUnique({
    where: { email: claims.email },
  });

  if (existingByEmail) {
    if (!existingByEmail.emailVerified) {
      return { status: "error", code: "email_conflict_unverified" };
    }
    const linked = await prisma.user.update({
      where: { id: existingByEmail.id },
      data: {
        googleId: claims.sub,
        name: existingByEmail.name || claims.name,
        avatarUrl: existingByEmail.avatarUrl || claims.picture,
        isVerified: true,
      },
    });
    return { status: "ok", user: linked, created: false };
  }

  // 3. Create new Knowora user with Google as provider
  const created = await prisma.user.create({
    data: {
      googleId: claims.sub,
      email: claims.email,
      emailVerified: true,
      isVerified: true,
      authProvider: "google",
      name: claims.name,
      avatarUrl: claims.picture,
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

  return { status: "ok", user: created, created: true };
}
