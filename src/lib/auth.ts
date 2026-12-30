import { randomBytes } from "crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { sha256Hex } from "./auth/crypto";
import { prisma } from "./db";

const SESSION_COOKIE = "knowora_session";

export function useCrossSiteCookies(): boolean {
  if (process.env.CROSS_SITE_COOKIES?.trim() === "true") return true;
  if (process.env.NODE_ENV !== "production") return false;
  return Boolean(
    process.env.FRONTEND_URL?.trim() || process.env.ALLOWED_ORIGINS?.trim()
  );
}

export function getAuthCookieOptions(maxAgeSeconds?: number) {
  const crossSite = useCrossSiteCookies();
  return {
    httpOnly: true,
    sameSite: (crossSite ? "none" : "lax") as "none" | "lax",
    secure: process.env.NODE_ENV === "production" || crossSite,
    path: "/",
    ...(typeof maxAgeSeconds === "number" ? { maxAge: maxAgeSeconds } : {}),
  };
}

function getSecretKey(): Uint8Array {
  const secret =
    process.env.AUTH_SECRET ||
    "knowora-fallback-dev-secret-change-me-32chars";
  return new TextEncoder().encode(secret);
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
}

export interface SessionPayload {
  userId: string;
  email?: string | null;
  phone?: string | null;
  name: string;
  avatarUrl?: string | null;
  sid?: string;
}

export async function createSessionToken(
  payload: SessionPayload,
  rememberMe = true
): Promise<string> {
  const exp = rememberMe ? "30d" : "1d";
  return await new SignJWT({
    userId: payload.userId,
    email: payload.email ?? null,
    phone: payload.phone ?? null,
    name: payload.name,
    avatarUrl: payload.avatarUrl ?? null,
    sid: payload.sid ?? undefined,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(getSecretKey());
}

export async function verifySessionToken(
  token: string
): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (typeof payload.userId !== "string") {
      return null;
    }
    return {
      userId: payload.userId,
      email: typeof payload.email === "string" ? payload.email : null,
      phone: typeof payload.phone === "string" ? payload.phone : null,
      name: typeof payload.name === "string" ? payload.name : "Knowora User",
      avatarUrl:
        typeof payload.avatarUrl === "string" ? payload.avatarUrl : null,
      sid: typeof payload.sid === "string" ? payload.sid : undefined,
    };
  } catch {
    return null;
  }
}

export async function setSessionCookie(token: string, rememberMe = true) {
  const cookieStore = await cookies();
  cookieStore.set(
    SESSION_COOKIE,
    token,
    getAuthCookieOptions(rememberMe ? 60 * 60 * 24 * 30 : undefined)
  );
}

/**
 * Creates a revocable server-side UserSession row and sets the HTTP-only signed cookie.
 */
export async function issueUserSession(
  user: {
    id: string;
    email?: string | null;
    phone?: string | null;
    name: string;
    avatarUrl?: string | null;
  },
  rememberMe = true
) {
  const rawSid = randomBytes(24).toString("hex");
  const ttlMs = rememberMe
    ? 1000 * 60 * 60 * 24 * 30 // 30 days
    : 1000 * 60 * 60 * 24; // 24 hours

  const session = await prisma.userSession.create({
    data: {
      userId: user.id,
      tokenHash: sha256Hex(rawSid),
      rememberMe,
      expiresAt: new Date(Date.now() + ttlMs),
    },
  });

  const token = await createSessionToken(
    {
      userId: user.id,
      email: user.email,
      phone: user.phone,
      name: user.name,
      avatarUrl: user.avatarUrl,
      sid: session.id,
    },
    rememberMe
  );
  await setSessionCookie(token, rememberMe);
  return session;
}

export async function clearSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, "", getAuthCookieOptions(0));
}

export async function revokeCurrentSession() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE)?.value;
    if (token) {
      const decoded = await verifySessionToken(token);
      if (decoded?.sid) {
        await prisma.userSession.updateMany({
          where: { id: decoded.sid, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    }
  } catch {
    // non-fatal
  }
  await clearSessionCookie();
}

export async function getSessionUser() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE)?.value;
    if (!token) return null;

    const decoded = await verifySessionToken(token);
    if (!decoded) return null;

    if (decoded.sid) {
      const sess = await prisma.userSession.findUnique({
        where: { id: decoded.sid },
      });
      if (!sess || sess.revokedAt || sess.expiresAt <= new Date()) {
        return null;
      }
    }

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      include: { preferences: true },
    });
    return user;
  } catch {
    return null;
  }
}
