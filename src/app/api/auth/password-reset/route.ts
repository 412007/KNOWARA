import { NextRequest, NextResponse } from "next/server";
import {
  hashPassword,
  normalizeEmail,
  normalizePhone,
  validatePasswordStrength,
} from "@/lib/auth/crypto";
import { verifyOtpChallenge } from "@/lib/auth/otpService";
import { prisma } from "@/lib/db";
import { checkRateLimit } from "@/lib/rateLimit";

export async function POST(req: NextRequest) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const rate = checkRateLimit(`pw-reset:${ip}`, 10, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many reset requests. Please try again shortly." },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const body = await req.json();
    const channel = body?.channel === "phone" ? "phone" : "email";
    const code = typeof body?.code === "string" ? body.code.trim() : "";
    const newPassword =
      typeof body?.newPassword === "string" ? body.newPassword : "";
    const confirmPassword =
      typeof body?.confirmPassword === "string" ? body.confirmPassword : "";

    if (newPassword !== confirmPassword) {
      return NextResponse.json(
        { error: "New password and Confirm Password do not match." },
        { status: 400 }
      );
    }

    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) {
      return NextResponse.json({ error: strength.message }, { status: 400 });
    }

    const target =
      channel === "email"
        ? normalizeEmail(typeof body?.email === "string" ? body.email : "")
        : normalizePhone(
            typeof body?.countryCode === "string" ? body.countryCode : "",
            typeof body?.phoneNumber === "string" ? body.phoneNumber : ""
          ) || "";

    if (!target || !code) {
      return NextResponse.json(
        { error: "Account identifier and verification code are required." },
        { status: 400 }
      );
    }

    const verifyRes = await verifyOtpChallenge({
      target,
      channel,
      purpose: "reset_password",
      code,
    });
    if (!verifyRes.ok) {
      return NextResponse.json({ error: verifyRes.error }, { status: 400 });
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

    const passwordHash = hashPassword(newPassword);

    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          ...(channel === "email"
            ? { emailVerified: true }
            : { phoneVerified: true }),
          isVerified: true,
        },
      }),
      // Revoke all active sessions after password reset
      prisma.userSession.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    return NextResponse.json({
      ok: true,
      message: "Password reset successfully. Please log in with your new password.",
    });
  } catch (err) {
    console.error("[Knowora /api/auth/password-reset error]", err);
    return NextResponse.json(
      { error: "Failed to reset password." },
      { status: 500 }
    );
  }
}
