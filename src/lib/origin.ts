import type { NextRequest } from "next/server";

function normalizeOrigin(raw?: string | null): string | null {
  const val = raw?.trim();
  if (!val) return null;
  try {
    return new URL(val).origin;
  } catch {
    return null;
  }
}

function getForwardedOrigin(req: NextRequest): string {
  const forwardedHost = req.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  if (forwardedHost) {
    const forwardedProto =
      req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
    return `${forwardedProto}://${forwardedHost}`;
  }
  return req.nextUrl.origin;
}

/**
 * Resolves the canonical backend origin (Render / API server), used for OAuth
 * provider callback URIs so Google/Apple return to the backend handler.
 */
export function getBackendOrigin(req: NextRequest): string {
  return (
    normalizeOrigin(process.env.BACKEND_URL) ||
    normalizeOrigin(process.env.RENDER_EXTERNAL_URL) ||
    getForwardedOrigin(req) ||
    normalizeOrigin(process.env.NEXT_PUBLIC_API_BASE_URL) ||
    req.nextUrl.origin
  );
}

/**
 * Resolves the canonical frontend origin (Vercel / UI host), used for browser
 * redirects back to `/profile`, `/login`, or `/signup` after backend auth.
 */
export function getFrontendOrigin(req: NextRequest): string {
  return (
    normalizeOrigin(process.env.FRONTEND_URL) ||
    normalizeOrigin(process.env.NEXT_PUBLIC_APP_URL) ||
    normalizeOrigin(process.env.RENDER_EXTERNAL_URL) ||
    getForwardedOrigin(req) ||
    req.nextUrl.origin
  );
}

/**
 * Backward-compatible alias for canonical public origin.
 */
export function getPublicOrigin(req: NextRequest): string {
  return getFrontendOrigin(req);
}
