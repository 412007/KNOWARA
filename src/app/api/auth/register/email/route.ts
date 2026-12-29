import { NextRequest, NextResponse } from "next/server";
import {
  hashPassword,
  isValidEmail,
  normalizeEmail,
  validatePasswordStrength,
} from "@/lib/auth/crypto";
import { EmailProviderNotConfiguredError } from "@/lib/auth/emailProvider";
import { createAndDeliverOtp } from "@/lib/auth/otpService";
import { prisma } from "@/lib/db";
import { checkRateLimit } from "@/lib/rateLimit";

export async function POST(req: NextRequest) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const rate = checkRateLimit(`reg-email:${ip}`, 10, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many signup attempts. Please try again shortly." },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const body = await req.json();
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const rawEmail = typeof body?.email === "string" ? body.email : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const confirmPassword =
      typeof body?.confirmPassword === "string" ? body.confirmPassword : "";

    if (name.length < 2 || name.length > 100) {
      return NextResponse.json(
        { error: "Please enter your full name (2–100 characters)." },
        { status: 400 }
      );
    }

    const email = normalizeEmail(rawEmail);
    if (!isValidEmail(email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    if (password !== confirmPassword) {
      return NextResponse.json(
        { error: "Password and Confirm Password do not match." },
        { status: 400 }
      );
    }

    const strength = validatePasswordStrength(password);
    if (!strength.valid) {
      return NextResponse.json({ error: strength.message }, { status: 400 });
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing && existing.emailVerified) {
      return NextResponse.json(
        { error: "An account with this email already exists. Please log in." },
        { status: 409 }
      );
    }

    const passwordHash = hashPassword(password);
    const createdFresh = !existing;

    const user = existing
      ? await prisma.user.update({
          where: { id: existing.id },
          data: { name, passwordHash, authProvider: "email" },
        })
      : await prisma.user.create({
          data: {
            name,
            email,
            emailVerified: false,
            isVerified: false,
            passwordHash,
            authProvider: "email",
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

    try {
      const { expiresInSeconds } = await createAndDeliverOtp({
        userId: user.id,
        target: email,
        channel: "email",
        purpose: "signup",
        name,
      });

      return NextResponse.json(
        {
          ok: true,
          channel: "email",
          target: email,
          expiresInSeconds,
          message: "Verification code sent to your email address.",
        },
        { status: 201 }
      );
    } catch (err) {
      if (createdFresh) {
        await prisma.user.delete({ where: { id: user.id } }).catch(() => {});
      }
      if (err instanceof EmailProviderNotConfiguredError) {
        return NextResponse.json({ error: err.message }, { status: 503 });
      }
      const msg =
        err instanceof Error ? err.message : "Failed to deliver verification email.";
      const status = msg.includes("Please wait") ? 429 : 502;
      return NextResponse.json({ error: msg }, { status });
    }
  } catch (err) {
    console.error("[Knowora /api/auth/register/email error]", err);
    return NextResponse.json(
      { error: "Unable to process email signup." },
      { status: 500 }
    );
  }
}
