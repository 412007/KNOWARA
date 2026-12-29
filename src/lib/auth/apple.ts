import { SignJWT, createRemoteJWKSet, importPKCS8, jwtVerify } from "jose";

const APPLE_JWKS = createRemoteJWKSet(
  new URL("https://appleid.apple.com/auth/keys")
);

export function isAppleOAuthConfigured(): boolean {
  return Boolean(
    process.env.APPLE_CLIENT_ID?.trim() &&
      process.env.APPLE_TEAM_ID?.trim() &&
      process.env.APPLE_KEY_ID?.trim() &&
      process.env.APPLE_PRIVATE_KEY?.trim()
  );
}

export function buildAppleAuthorizeUrl(params: {
  redirectUri: string;
  state: string;
  nonce: string;
}): string {
  const query = new URLSearchParams({
    client_id: process.env.APPLE_CLIENT_ID!.trim(),
    redirect_uri: params.redirectUri,
    response_type: "code id_token",
    response_mode: "form_post",
    scope: "name email",
    state: params.state,
    nonce: params.nonce,
  });
  return `https://appleid.apple.com/auth/authorize?${query.toString()}`;
}

export async function createAppleClientSecret(): Promise<string> {
  const clientId = process.env.APPLE_CLIENT_ID!.trim();
  const teamId = process.env.APPLE_TEAM_ID!.trim();
  const keyId = process.env.APPLE_KEY_ID!.trim();
  const rawKey = process.env.APPLE_PRIVATE_KEY!.replace(/\\n/g, "\n").trim();

  const privateKey = await importPKCS8(rawKey, "ES256");
  const now = Math.floor(Date.now() / 1000);

  return await new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: keyId })
    .setIssuer(teamId)
    .setSubject(clientId)
    .setAudience("https://appleid.apple.com")
    .setIssuedAt(now)
    .setExpirationTime(now + 60 * 5)
    .sign(privateKey);
}

export interface VerifiedAppleClaims {
  sub: string;
  email?: string;
  emailVerified: boolean;
  isPrivateEmail: boolean;
}

export async function verifyAppleIdentityToken(
  idToken: string,
  expectedNonce?: string
): Promise<VerifiedAppleClaims> {
  const clientId = process.env.APPLE_CLIENT_ID!.trim();
  const { payload } = await jwtVerify(idToken, APPLE_JWKS, {
    issuer: "https://appleid.apple.com",
    audience: clientId,
  });

  if (expectedNonce && payload.nonce !== expectedNonce) {
    throw new Error("Apple ID token nonce mismatch");
  }
  if (typeof payload.sub !== "string" || !payload.sub) {
    throw new Error("Missing Apple subject identifier");
  }

  const emailVerified =
    payload.email_verified === true || payload.email_verified === "true";
  const isPrivateEmail =
    payload.is_private_email === true || payload.is_private_email === "true";

  return {
    sub: payload.sub,
    email: typeof payload.email === "string" ? payload.email.toLowerCase() : undefined,
    emailVerified,
    isPrivateEmail,
  };
}

export async function exchangeAppleCode(
  code: string,
  redirectUri: string
): Promise<{ id_token?: string; access_token?: string }> {
  const clientSecret = await createAppleClientSecret();
  const res = await fetch("https://appleid.apple.com/auth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.APPLE_CLIENT_ID!.trim(),
      client_secret: clientSecret,
      code,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
    }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Apple token exchange failed (${res.status}): ${errText}`);
  }
  return (await res.json()) as { id_token?: string; access_token?: string };
}
