import nodemailer from "nodemailer";

export class EmailProviderNotConfiguredError extends Error {
  constructor() {
    super(
      "Email OTP provider is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM (or RESEND_API_KEY) in .env."
    );
    this.name = "EmailProviderNotConfiguredError";
  }
}

export function isEmailProviderConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() || process.env.RESEND_API_KEY?.trim()
  );
}

export async function sendOtpEmail(params: {
  to: string;
  name?: string;
  otp: string;
  purpose: "signup" | "login" | "reset_password" | "verify";
}): Promise<void> {
  const { to, name, otp, purpose } = params;
  const from =
    process.env.SMTP_FROM?.trim() ||
    process.env.SMTP_USER?.trim() ||
    "Knowora Auth <no-reply@knowora.org>";

  const subjectMap = {
    signup: "Verify your Knowora account",
    login: "Your Knowora sign-in verification code",
    reset_password: "Reset your Knowora password",
    verify: "Knowora verification code",
  };

  const subject = subjectMap[purpose];
  const greeting = name ? `Hello ${name},` : "Hello,";
  const textBody = `${greeting}\n\nYour Knowora verification code is: ${otp}\n\nThis code expires in 10 minutes. Never share this code with anyone.\n\nIf you did not request this, you can safely ignore this email.\n\n— Knowora`;
  const htmlBody = `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:16px">
    <h2 style="margin:0 0 12px;color:#0f172a">KNOWORA</h2>
    <p style="color:#334155;font-size:15px">${greeting}</p>
    <p style="color:#334155;font-size:15px">Use the verification code below to complete your request:</p>
    <div style="margin:20px 0;padding:16px;background:#f1f5f9;border-radius:12px;text-align:center;font-size:28px;font-weight:700;letter-spacing:6px;color:#0f172a">${otp}</div>
    <p style="color:#64748b;font-size:13px">This code expires in 10 minutes. If you didn't request it, please ignore this email.</p>
  </div>`;

  // 1. Prefer SMTP if SMTP_HOST is configured
  const smtpHost = process.env.SMTP_HOST?.trim();
  if (smtpHost) {
    const port = parseInt(process.env.SMTP_PORT || "587", 10);
    const secure =
      process.env.SMTP_SECURE === "true" || port === 465;
    const user = process.env.SMTP_USER?.trim();
    const pass = process.env.SMTP_PASS?.trim();

    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port,
      secure,
      ...(user && pass ? { auth: { user, pass } } : {}),
      tls:
        process.env.SMTP_ALLOW_INSECURE === "true"
          ? { rejectUnauthorized: false }
          : undefined,
    });

    await transporter.sendMail({
      from,
      to,
      subject,
      text: textBody,
      html: htmlBody,
    });
    return;
  }

  // 2. Resend API fallback if RESEND_API_KEY is configured
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${resendKey}`,
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        text: textBody,
        html: htmlBody,
      }),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Resend API error (${res.status}): ${errText}`);
    }
    return;
  }

  throw new EmailProviderNotConfiguredError();
}
