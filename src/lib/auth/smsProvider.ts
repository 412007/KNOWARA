export class SmsProviderNotConfiguredError extends Error {
  constructor() {
    super(
      "SMS OTP provider (Twilio) is not configured. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER (or TWILIO_VERIFY_SERVICE_SID) in .env."
    );
    this.name = "SmsProviderNotConfiguredError";
  }
}

export function getSmsMode(): "twilio_sms" | "twilio_verify" | "unconfigured" {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  if (!sid || !token) return "unconfigured";
  if (process.env.TWILIO_VERIFY_SERVICE_SID?.trim()) return "twilio_verify";
  if (process.env.TWILIO_FROM_NUMBER?.trim()) return "twilio_sms";
  return "unconfigured";
}

export function isSmsProviderConfigured(): boolean {
  return getSmsMode() !== "unconfigured";
}

function twilioBasicAuth(): string {
  const sid = process.env.TWILIO_ACCOUNT_SID!.trim();
  const token = process.env.TWILIO_AUTH_TOKEN!.trim();
  return `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`;
}

function twilioBaseUrl(): string {
  return (
    process.env.TWILIO_API_BASE_URL?.trim().replace(/\/+$/, "") ||
    "https://api.twilio.com"
  );
}

/**
 * Sends a real SMS OTP via Twilio Programmable SMS, or initiates Twilio Verify.
 */
export async function sendSmsOtp(params: {
  toPhoneE164: string;
  otp?: string;
  purpose: "signup" | "login" | "reset_password" | "verify";
}): Promise<{ mode: "twilio_sms" | "twilio_verify" }> {
  const mode = getSmsMode();
  if (mode === "unconfigured") {
    throw new SmsProviderNotConfiguredError();
  }

  const sid = process.env.TWILIO_ACCOUNT_SID!.trim();
  const baseUrl = twilioBaseUrl();

  if (mode === "twilio_verify") {
    const serviceSid = process.env.TWILIO_VERIFY_SERVICE_SID!.trim();
    const res = await fetch(
      `${baseUrl}/v2/Services/${encodeURIComponent(serviceSid)}/Verifications`,
      {
        method: "POST",
        headers: {
          Authorization: twilioBasicAuth(),
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          To: params.toPhoneE164,
          Channel: "sms",
        }),
      }
    );
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Twilio Verify send failed (${res.status}): ${errText}`);
    }
    return { mode: "twilio_verify" };
  }

  // Twilio Programmable SMS
  const from = process.env.TWILIO_FROM_NUMBER!.trim();
  const bodyText = `Your Knowora verification code is ${params.otp}. It expires in 10 minutes.`;
  const res = await fetch(
    `${baseUrl}/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
    {
      method: "POST",
      headers: {
        Authorization: twilioBasicAuth(),
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        To: params.toPhoneE164,
        From: from,
        Body: bodyText,
      }),
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Twilio SMS send failed (${res.status}): ${errText}`);
  }
  return { mode: "twilio_sms" };
}

export async function verifyTwilioVerifyCode(params: {
  toPhoneE164: string;
  code: string;
}): Promise<boolean> {
  if (getSmsMode() !== "twilio_verify") return false;
  const serviceSid = process.env.TWILIO_VERIFY_SERVICE_SID!.trim();
  const baseUrl = twilioBaseUrl();

  const res = await fetch(
    `${baseUrl}/v2/Services/${encodeURIComponent(serviceSid)}/VerificationCheck`,
    {
      method: "POST",
      headers: {
        Authorization: twilioBasicAuth(),
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        To: params.toPhoneE164,
        Code: params.code,
      }),
    }
  );
  if (!res.ok) return false;
  const data = (await res.json()) as { status?: string; valid?: boolean };
  return data.status === "approved" || data.valid === true;
}
