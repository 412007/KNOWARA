import { NextRequest, NextResponse } from "next/server";
import {
  isValidEmail,
  normalizeEmail,
  normalizePhone,
} from "@/lib/auth/crypto";
import { EmailProviderNotConfiguredError } from "@/lib/auth/emailProvider";
import { createAndDeliverOtp, type OtpPurpose } from "@/lib/auth/otpService";
import { SmsProviderNotConfiguredError } from "@/lib/auth/smsProvider";
import { prisma } from "@/lib/db";
import { checkRateLimit } from "@/lib/rateLimit";

export async function POST(req: NextRequest) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const rate = checkRateLimit(`otp-send:${ip}`, 10, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many OTP requests. Please wait a minute." },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const body = await req.json();
    const channel = body?.channel === "phone" ? "phone" : "email";
    const purpose: OtpPurpose =
      body?.purpose === "signup" ||
      body?.purpose === "login" ||
      body?.purpose === "reset_password" ||
      body?.purpose === "verify"
        ? body.purpose
        : "login";

    let target = "";
    if (channel === "email") {
      target = normalizeEmail(typeof body?.email === "string" ? body.email : "");
      if (!isValidEmail(target)) {
        return NextResponse.json(
          { error: "Please enter a valid email address." },
          { status: 400 }
        );
      }
    } else {
      const e164 = normalizePhone(
        typeof body?.countryCode === "string" ? body.countryCode : "",
        typeof body?.phoneNumber === "string" ? body.phoneNumber : ""
      );
      if (!e164) {
        return NextResponse.json(
          { error: "Please enter a valid phone number and country code." },
          { status: 400 }
        );
      }
      target = e164;
    }

    const user =
      channel === "email"
        ? await prisma.user.findUnique({ where: { email: target } })
        : await prisma.user.findUnique({ where: { phone: target } });

    if (!user) {
      return NextResponse.json(
        {
          error:
            channel === "email"
              ? "No Knowora account found for this email address."
              : "No Knowora account found for this phone number.",
        },
        { status: 404 }
      );
    }

    try {
      const { expiresInSeconds } = await createAndDeliverOtp({
        userId: user.id,
        target,
        channel,
        purpose,
        name: user.name,
      });

      return NextResponse.json({
        ok: true,
        channel,
        target,
        purpose,
        expiresInSeconds,
        message: `Verification code sent via ${channel === "email" ? "email" : "SMS"}.`,
      });
    } catch (err) {
      if (
        err instanceof EmailProviderNotConfiguredError ||
        err instanceof SmsProviderNotConfiguredError
      ) {
        return NextResponse.json({ error: err.message }, { status: 503 });
      }
      const msg = err instanceof Error ? err.message : "Failed to send OTP.";
      const status = msg.includes("Please wait") ? 429 : 502;
      return NextResponse.json({ error: msg }, { status });
    }
  } catch (err) {
    console.error("[Knowora /api/auth/otp/send error]", err);
    return NextResponse.json(
      { error: "Failed to process OTP request." },
      { status: 500 }
    );
  }
}
