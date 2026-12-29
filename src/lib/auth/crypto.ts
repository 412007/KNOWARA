import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  scryptSync,
  timingSafeEqual,
} from "crypto";

function getHmacKey(): string {
  return (
    process.env.AUTH_SECRET ||
    "knowora-fallback-dev-secret-change-me-32chars"
  );
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 254;
}

export function normalizePhone(countryCode: string, phoneNumber: string): string | null {
  const ccDigits = countryCode.replace(/[^\d]/g, "");
  const numDigits = phoneNumber.replace(/[^\d]/g, "").replace(/^0+/, "");
  if (!ccDigits || !numDigits) return null;
  const e164 = `+${ccDigits}${numDigits}`;
  if (!/^\+[1-9]\d{6,14}$/.test(e164)) return null;
  return e164;
}

export function validatePasswordStrength(password: string): {
  valid: boolean;
  score: number;
  message?: string;
} {
  if (typeof password !== "string" || password.length < 8) {
    return {
      valid: false,
      score: 1,
      message: "Password must be at least 8 characters long.",
    };
  }
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSpecial = /[^A-Za-z0-9]/.test(password);

  const score = [
    password.length >= 10,
    hasUpper,
    hasLower,
    hasDigit,
    hasSpecial,
  ].filter(Boolean).length;

  if (!hasUpper || !hasLower || !hasDigit) {
    return {
      valid: false,
      score,
      message:
        "Password must include uppercase, lowercase, and at least one number.",
    };
  }
  return { valid: true, score };
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(":");
  if (!salt || !expectedHex) return false;
  const derived = scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

export function generateNumericOtp(): string {
  return String(randomInt(100000, 1000000));
}

export function hashOtp(code: string, target: string, purpose: string): string {
  return createHmac("sha256", getHmacKey())
    .update(`${purpose}:${target}:${code}`)
    .digest("hex");
}

export function verifyOtpHash(
  code: string,
  target: string,
  purpose: string,
  storedHash: string
): boolean {
  const candidate = Buffer.from(hashOtp(code, target, purpose), "hex");
  const expected = Buffer.from(storedHash, "hex");
  if (candidate.length !== expected.length) return false;
  return timingSafeEqual(candidate, expected);
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
