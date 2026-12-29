import { NextRequest, NextResponse } from "next/server";
import { issueUserSession } from "@/lib/auth";
import { normalizeEmail, normalizePhone } from "@/lib/auth/crypto";
import { verifyOtpChallenge, type OtpPurpose } from "@/lib/auth/otpService";
import { prisma } from "@/lib/db";
import { checkRateLimit } from "@/lib/rateLimit";

export async function POST(req: NextRequest) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const rate = checkRateLimit(`otp-verify:${ip}`, 20, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many verification attempts. Please try again later." },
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
        : "signup";
    const code = typeof body?.code === "string" ? body.code.trim() : "";
    const rememberMe = body?.rememberMe !== false;

    const target =
      channel === "email"
        ? normalizeEmail(typeof body?.email === "string" ? body.email : "")
        : normalizePhone(
            typeof body?.countryCode === "string" ? body.countryCode : "",
            typeof body?.phoneNumber === "string" ? body.phoneNumber : ""
          ) || "";

    if (!target || !code) {
      return NextResponse.json(
        { error: "Verification target and code are required." },
        { status: 400 }
      );
    }

    const result = await verifyOtpChallenge({
      target,
      channel,
      purpose,
      code,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    const user =
      channel === "email"
        ? await prisma.user.findUnique({ where: { email: target } })
        : await prisma.user.findUnique({ where: { phone: target } });

    if (!user) {
      return NextResponse.json(
        { error: "Account not found." },
        { status: 404 }
      );
    }

    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: {
        ...(channel === "email" ? { emailVerified: true } : { phoneVerified: true }),
        isVerified: true,
      },
    });

    await issueUserSession(updatedUser, rememberMe);

    return NextResponse.json({
      ok: true,
      user: {
        id: updatedUser.id,
        name: updatedUser.name,
        email: updatedUser.email,
        phone: updatedUser.phone,
        emailVerified: updatedUser.emailVerified,
        phoneVerified: updatedUser.phoneVerified,
        authProvider: updatedUser.authProvider,
        isVerified: updatedUser.isVerified,
      },
    });
  } catch (err) {
    console.error("[Knowora /api/auth/otp/verify error]", err);
    return NextResponse.json(
      { error: "Failed to verify code." },
      { status: 500 }
    );
  }
}
