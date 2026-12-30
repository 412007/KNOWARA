import { NextRequest, NextResponse } from "next/server";

interface AllowedOriginsConfig {
  exact: Set<string>;
  patterns: RegExp[];
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function addOriginPattern(cfg: AllowedOriginsConfig, raw: string) {
  const cleaned = raw.trim().replace(/\/+$/, "");
  if (!cleaned) return;

  if (cleaned.includes("*")) {
    const regexStr =
      "^" +
      cleaned
        .split("*")
        .map((segment) => escapeRegex(segment))
        .join("[a-zA-Z0-9.-]+") +
      "$";
    try {
      cfg.patterns.push(new RegExp(regexStr, "i"));
    } catch {
      // ignore invalid pattern
    }
    return;
  }

  try {
    cfg.exact.add(new URL(cleaned).origin);
  } catch {
    cfg.exact.add(cleaned);
  }
}

function getAllowedOrigins(req: NextRequest): AllowedOriginsConfig {
  const cfg: AllowedOriginsConfig = {
    exact: new Set<string>(),
    patterns: [],
  };
  cfg.exact.add(req.nextUrl.origin);

  const forwardedHost = req.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  if (forwardedHost) {
    const forwardedProto =
      req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
    cfg.exact.add(`${forwardedProto}://${forwardedHost}`);
  }

  for (const candidate of [
    process.env.FRONTEND_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.BACKEND_URL,
    process.env.RENDER_EXTERNAL_URL,
  ]) {
    if (candidate?.trim()) {
      addOriginPattern(cfg, candidate);
    }
  }

  const rawCors = process.env.ALLOWED_ORIGINS?.trim();
  if (rawCors) {
    for (const part of rawCors.split(",")) {
      addOriginPattern(cfg, part);
    }
  }

  return cfg;
}

function isOriginAllowed(
  origin: string | null,
  cfg: AllowedOriginsConfig
): boolean {
  if (!origin) return false;
  if (cfg.exact.has(origin)) return true;
  return cfg.patterns.some((rx) => rx.test(origin));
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
  const originAllowed = isOriginAllowed(origin, allowedOrigins);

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
