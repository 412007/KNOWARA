import { NextRequest, NextResponse } from "next/server";
import {
  hashPassword,
  normalizePhone,
  validatePasswordStrength,
} from "@/lib/auth/crypto";
import { createAndDeliverOtp } from "@/lib/auth/otpService";
import { SmsProviderNotConfiguredError } from "@/lib/auth/smsProvider";
import { prisma } from "@/lib/db";
import { checkRateLimit } from "@/lib/rateLimit";

export async function POST(req: NextRequest) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const rate = checkRateLimit(`reg-phone:${ip}`, 10, 60_000);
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
    const countryCode =
      typeof body?.countryCode === "string" ? body.countryCode : "";
    const phoneNumber =
      typeof body?.phoneNumber === "string" ? body.phoneNumber : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (name.length < 2 || name.length > 100) {
      return NextResponse.json(
        { error: "Please enter your full name (2–100 characters)." },
        { status: 400 }
      );
    }

    const e164Phone = normalizePhone(countryCode, phoneNumber);
    if (!e164Phone) {
      return NextResponse.json(
        { error: "Please enter a valid international phone number and country code." },
        { status: 400 }
      );
    }

    const strength = validatePasswordStrength(password);
    if (!strength.valid) {
      return NextResponse.json({ error: strength.message }, { status: 400 });
    }

    const existing = await prisma.user.findUnique({
      where: { phone: e164Phone },
    });
    if (existing && existing.phoneVerified) {
      return NextResponse.json(
        { error: "An account with this phone number already exists. Please log in." },
        { status: 409 }
      );
    }

    const passwordHash = hashPassword(password);
    const createdFresh = !existing;

    const user = existing
      ? await prisma.user.update({
          where: { id: existing.id },
          data: { name, passwordHash, authProvider: "phone" },
        })
      : await prisma.user.create({
          data: {
            name,
            phone: e164Phone,
            phoneVerified: false,
            isVerified: false,
            passwordHash,
            authProvider: "phone",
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
        target: e164Phone,
        channel: "phone",
        purpose: "signup",
        name,
      });

      return NextResponse.json(
        {
          ok: true,
          channel: "phone",
          target: e164Phone,
          expiresInSeconds,
          message: "SMS verification code sent to your phone number.",
        },
        { status: 201 }
      );
    } catch (err) {
      if (createdFresh) {
        await prisma.user.delete({ where: { id: user.id } }).catch(() => {});
      }
      if (err instanceof SmsProviderNotConfiguredError) {
        return NextResponse.json({ error: err.message }, { status: 503 });
      }
      const msg =
        err instanceof Error ? err.message : "Failed to send SMS verification code.";
      const status = msg.includes("Please wait") ? 429 : 502;
      return NextResponse.json({ error: msg }, { status });
    }
  } catch (err) {
    console.error("[Knowora /api/auth/register/phone error]", err);
    return NextResponse.json(
      { error: "Unable to process phone signup." },
      { status: 500 }
    );
  }
}
