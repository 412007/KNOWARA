import { prisma } from "../db";
import { generateNumericOtp, hashOtp, verifyOtpHash } from "./crypto";
import { sendOtpEmail } from "./emailProvider";
import {
  getSmsMode,
  sendSmsOtp,
  verifyTwilioVerifyCode,
} from "./smsProvider";

export type OtpChannel = "email" | "phone";
export type OtpPurpose = "signup" | "login" | "reset_password" | "verify";

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const RESEND_COOLDOWN_MS = 30 * 1000; // 30 seconds
const MAX_ATTEMPTS = 5;

export async function createAndDeliverOtp(params: {
  userId?: string | null;
  target: string;
  channel: OtpChannel;
  purpose: OtpPurpose;
  name?: string;
}): Promise<{ expiresInSeconds: number }> {
  const { userId, target, channel, purpose, name } = params;

  // Enforce resend cooldown
  const latest = await prisma.otpChallenge.findFirst({
    where: {
      target,
      channel,
      purpose,
      consumedAt: null,
    },
    orderBy: { createdAt: "desc" },
  });

  if (latest) {
    const elapsed = Date.now() - latest.createdAt.getTime();
    if (elapsed < RESEND_COOLDOWN_MS) {
      const waitSec = Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000);
      throw new Error(
        `Please wait ${waitSec}s before requesting a new verification code.`
      );
    }
  }

  // Invalidate prior active OTPs for this target & purpose
  await prisma.otpChallenge.updateMany({
    where: { target, channel, purpose, consumedAt: null },
    data: { consumedAt: new Date() },
  });

  const code = generateNumericOtp();
  const codeHash = hashOtp(code, target, purpose);

  const challenge = await prisma.otpChallenge.create({
    data: {
      userId: userId ?? null,
      target,
      channel,
      purpose,
      codeHash,
      maxAttempts: MAX_ATTEMPTS,
      expiresAt: new Date(Date.now() + OTP_TTL_MS),
    },
  });

  try {
    if (channel === "email") {
      await sendOtpEmail({ to: target, name, otp: code, purpose });
    } else {
      await sendSmsOtp({ toPhoneE164: target, otp: code, purpose });
    }
  } catch (err) {
    // Clean up undelivered challenge so cooldown doesn't block after config fix
    await prisma.otpChallenge.delete({ where: { id: challenge.id } }).catch(() => {});
    throw err;
  }

  return { expiresInSeconds: Math.floor(OTP_TTL_MS / 1000) };
}

export async function verifyOtpChallenge(params: {
  target: string;
  channel: OtpChannel;
  purpose: OtpPurpose;
  code: string;
}): Promise<{ ok: true; userId: string | null } | { ok: false; error: string }> {
  const { target, channel, purpose, code } = params;
  const trimmedCode = code.trim();
  if (!/^\d{4,8}$/.test(trimmedCode)) {
    return { ok: false, error: "Invalid verification code format." };
  }

  const challenge = await prisma.otpChallenge.findFirst({
    where: {
      target,
      channel,
      purpose,
      consumedAt: null,
    },
    orderBy: { createdAt: "desc" },
  });

  if (!challenge) {
    return {
      ok: false,
      error: "No active verification code found. Please request a new code.",
    };
  }

  if (challenge.expiresAt <= new Date()) {
    await prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { consumedAt: new Date() },
    });
    return {
      ok: false,
      error: "Verification code has expired. Please request a new code.",
    };
  }

  if (challenge.attempts >= challenge.maxAttempts) {
    await prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { consumedAt: new Date() },
    });
    return {
      ok: false,
      error: "Maximum verification attempts exceeded. Please request a new code.",
    };
  }

  let matched = false;
  if (channel === "phone" && getSmsMode() === "twilio_verify") {
    matched = await verifyTwilioVerifyCode({
      toPhoneE164: target,
      code: trimmedCode,
    });
  } else {
    matched = verifyOtpHash(trimmedCode, target, purpose, challenge.codeHash);
  }

  if (!matched) {
    const nextAttempts = challenge.attempts + 1;
    await prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: {
        attempts: nextAttempts,
        ...(nextAttempts >= challenge.maxAttempts
          ? { consumedAt: new Date() }
          : {}),
      },
    });
    const remaining = Math.max(0, challenge.maxAttempts - nextAttempts);
    return {
      ok: false,
      error:
        remaining > 0
          ? `Incorrect verification code. ${remaining} attempt(s) remaining.`
          : "Maximum verification attempts exceeded. Please request a new code.",
    };
  }

  await prisma.otpChallenge.update({
    where: { id: challenge.id },
    data: { consumedAt: new Date() },
  });

  return { ok: true, userId: challenge.userId };
}
