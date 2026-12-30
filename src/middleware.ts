import { NextRequest, NextResponse } from "next/server";

function getAllowedOrigins(req: NextRequest): Set<string> {
  const origins = new Set<string>();
  origins.add(req.nextUrl.origin);

  const forwardedHost = req.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  if (forwardedHost) {
    const forwardedProto =
      req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
    origins.add(`${forwardedProto}://${forwardedHost}`);
  }

  for (const candidate of [
    process.env.NEXT_PUBLIC_APP_URL?.trim(),
    process.env.RENDER_EXTERNAL_URL?.trim(),
  ]) {
    if (!candidate) continue;
    try {
      origins.add(new URL(candidate).origin);
    } catch {
      // ignore invalid URL
    }
  }

  const rawCors = process.env.ALLOWED_ORIGINS?.trim();
  if (rawCors) {
    for (const part of rawCors.split(",")) {
      const cleaned = part.trim().replace(/\/+$/, "");
      if (cleaned) origins.add(cleaned);
    }
  }

  return origins;
}

function applySecurityHeaders(res: NextResponse) {
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("X-Frame-Options", "SAMEORIGIN");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(self), geolocation=()"
  );
  if (process.env.NODE_ENV === "production") {
    res.headers.set(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains"
    );
  }
}

export function middleware(req: NextRequest) {
  const pathname = req.nextUrl.pathname;
  const isApiOrHealth =
    pathname.startsWith("/api/") || pathname === "/health";

  if (!isApiOrHealth) {
    const res = NextResponse.next();
    applySecurityHeaders(res);
    return res;
  }

  const origin = req.headers.get("origin");
  const allowedOrigins = getAllowedOrigins(req);
  const originAllowed = Boolean(origin && allowedOrigins.has(origin));

  if (req.method === "OPTIONS") {
    if (origin && !originAllowed) {
      return new NextResponse(null, { status: 403 });
    }
    const preflight = new NextResponse(null, { status: 204 });
    if (origin && originAllowed) {
      preflight.headers.set("Access-Control-Allow-Origin", origin);
      preflight.headers.set("Access-Control-Allow-Credentials", "true");
      preflight.headers.set(
        "Access-Control-Allow-Methods",
        "GET, POST, PATCH, DELETE, OPTIONS"
      );
      preflight.headers.set(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization"
      );
      preflight.headers.set("Vary", "Origin");
    }
    applySecurityHeaders(preflight);
    return preflight;
  }

  const res = NextResponse.next();
  if (origin && originAllowed) {
    res.headers.set("Access-Control-Allow-Origin", origin);
    res.headers.set("Access-Control-Allow-Credentials", "true");
    res.headers.set("Vary", "Origin");
  }
  applySecurityHeaders(res);
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
