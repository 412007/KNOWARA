import { NextRequest, NextResponse } from "next/server";
import { issueUserSession } from "@/lib/auth";
import {
  isValidEmail,
  normalizeEmail,
  normalizePhone,
  verifyPassword,
} from "@/lib/auth/crypto";
import { prisma } from "@/lib/db";
import { checkRateLimit } from "@/lib/rateLimit";

export async function POST(req: NextRequest) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const rate = checkRateLimit(`login:${ip}`, 15, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many login attempts. Please wait a minute and try again." },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const body = await req.json();
    const method = body?.method === "phone" ? "phone" : "email";
    const password = typeof body?.password === "string" ? body.password : "";
    const rememberMe = body?.rememberMe !== false;

    if (!password) {
      return NextResponse.json(
        { error: "Password is required." },
        { status: 400 }
      );
    }

    let user = null;
    let target = "";

    if (method === "email") {
      target = normalizeEmail(typeof body?.email === "string" ? body.email : "");
      if (!isValidEmail(target)) {
        return NextResponse.json(
          { error: "Please enter a valid email address." },
          { status: 400 }
        );
      }
      user = await prisma.user.findUnique({ where: { email: target } });
    } else {
      const e164 = normalizePhone(
        typeof body?.countryCode === "string" ? body.countryCode : "",
        typeof body?.phoneNumber === "string" ? body.phoneNumber : ""
      );
      if (!e164) {
        return NextResponse.json(
          { error: "Please enter a valid country code and phone number." },
          { status: 400 }
        );
      }
      target = e164;
      user = await prisma.user.findUnique({ where: { phone: e164 } });
    }

    if (!user || !user.passwordHash) {
      return NextResponse.json(
        {
          error:
            user && !user.passwordHash
              ? `This account signs in with ${user.authProvider}. Use ${user.authProvider} Sign-In or reset password.`
              : "Invalid credentials.",
        },
        { status: 401 }
      );
    }

    if (!verifyPassword(password, user.passwordHash)) {
      return NextResponse.json(
        { error: "Invalid credentials." },
        { status: 401 }
      );
    }

    const verified =
      method === "email" ? user.emailVerified : user.phoneVerified;
    if (!verified) {
      return NextResponse.json(
        {
          error:
            method === "email"
              ? "Please verify your email address with OTP before logging in."
              : "Please verify your phone number with OTP before logging in.",
          needsVerification: true,
          channel: method,
          target,
        },
        { status: 403 }
      );
    }

    await issueUserSession(user, rememberMe);

    return NextResponse.json({
      ok: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        emailVerified: user.emailVerified,
        phoneVerified: user.phoneVerified,
        authProvider: user.authProvider,
        isVerified: user.isVerified,
      },
    });
  } catch (err) {
    console.error("[Knowora /api/auth/login error]", err);
    return NextResponse.json(
      { error: "Unable to sign in right now." },
      { status: 500 }
    );
  }
}
