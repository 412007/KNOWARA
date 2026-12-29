"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  Phone,
  RefreshCw,
} from "lucide-react";
import {
  formatGoogleAuthError,
  GoogleSignInButton,
} from "@/components/GoogleSignInButton";
import { apiFetch, apiUrl } from "@/lib/apiClient";
import { COUNTRY_CODES } from "@/lib/countryCodes";

type SignupTab = "email" | "phone";

function getPasswordStrength(pw: string): {
  score: number;
  label: string;
  color: string;
} {
  if (!pw) return { score: 0, label: "", color: "bg-slate-200" };
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw)) score++;
  if (/[a-z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;

  if (score <= 2) return { score, label: "Weak", color: "bg-rose-500" };
  if (score <= 4) return { score, label: "Good", color: "bg-amber-500" };
  return { score, label: "Strong", color: "bg-emerald-500" };
}

function SignupInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const googleNotice = searchParams.get("google") || searchParams.get("oauth");
  const [tab, setTab] = useState<SignupTab>("email");

  // Email fields
  const [emailName, setEmailName] = useState("");
  const [email, setEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showEmailPw, setShowEmailPw] = useState(false);

  // Phone fields
  const [phoneName, setPhoneName] = useState("");
  const [countryCode, setCountryCode] = useState("+91");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [phonePassword, setPhonePassword] = useState("");
  const [showPhonePw, setShowPhonePw] = useState(false);

  // OTP state
  const [pendingOtp, setPendingOtp] = useState<{
    channel: "email" | "phone";
    target: string;
  } | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);

  // Provider & feedback state
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [providerFlags, setProviderFlags] = useState({
    emailOtpConfigured: false,
    smsOtpConfigured: false,
    appleOAuthConfigured: false,
    googleOAuthConfigured: false,
  });

  useEffect(() => {
    apiFetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        if (d.user) {
          router.replace("/profile");
          return;
        }
        setProviderFlags({
          emailOtpConfigured: Boolean(d.emailOtpConfigured),
          smsOtpConfigured: Boolean(d.smsOtpConfigured),
          appleOAuthConfigured: Boolean(d.appleOAuthConfigured),
          googleOAuthConfigured: Boolean(d.googleOAuthConfigured),
        });
      })
      .catch(() => {});
  }, [router]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

  useEffect(() => {
    const msg = formatGoogleAuthError(googleNotice);
    if (msg) setError(msg);
  }, [googleNotice]);

  const emailStrength = getPasswordStrength(emailPassword);
  const phoneStrength = getPasswordStrength(phonePassword);

  const handleEmailSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const res = await apiFetch("/api/auth/register/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: emailName,
          email,
          password: emailPassword,
          confirmPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Email signup failed.");
        return;
      }
      setPendingOtp({ channel: "email", target: json.target });
      setResendCooldown(30);
      setSuccessMsg(json.message);
    } catch {
      setError("Network error while creating your account.");
    } finally {
      setLoading(false);
    }
  };

  const handlePhoneSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const res = await apiFetch("/api/auth/register/phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: phoneName,
          countryCode,
          phoneNumber,
          password: phonePassword,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Phone signup failed.");
        return;
      }
      setPendingOtp({ channel: "phone", target: json.target });
      setResendCooldown(30);
      setSuccessMsg(json.message);
    } catch {
      setError("Network error while creating your account.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingOtp) return;
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: pendingOtp.channel,
          purpose: "signup",
          code: otpCode,
          rememberMe: true,
          ...(pendingOtp.channel === "email"
            ? { email: pendingOtp.target }
            : { countryCode, phoneNumber }),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "OTP verification failed.");
        return;
      }
      router.push("/profile");
    } catch {
      setError("Network error while verifying code.");
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (!pendingOtp || resendCooldown > 0) return;
    setError(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const res = await apiFetch("/api/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: pendingOtp.channel,
          purpose: "signup",
          ...(pendingOtp.channel === "email"
            ? { email: pendingOtp.target }
            : { countryCode, phoneNumber }),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not resend verification code.");
        return;
      }
      setResendCooldown(30);
      setSuccessMsg(json.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl px-4 py-10 sm:py-14">
      <div className="glass-card rounded-3xl p-6 sm:p-8 space-y-6 animate-fade-up">
        <div className="text-center">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Create your Knowora account
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Save verified answers, history, and research preferences.
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-3.5 text-xs sm:text-sm text-rose-800 dark:text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 p-3.5 text-xs sm:text-sm text-emerald-800 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        {pendingOtp ? (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 p-4 text-sm text-slate-700 dark:text-slate-300">
              Enter the 6-digit verification code sent to{" "}
              <strong className="text-slate-900 dark:text-white">
                {pendingOtp.target}
              </strong>
              . Codes expire in 10 minutes.
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Verification Code (OTP)
              </label>
              <div className="relative">
                <KeyRound className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="6-digit code"
                  className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-10 pr-4 py-2.5 text-base tracking-widest font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || otpCode.length < 4}
              className="w-full rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 py-2.5 text-sm font-semibold text-white transition"
            >
              {loading ? "Verifying..." : "Verify & Complete Signup"}
            </button>

            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-1">
              <button
                type="button"
                disabled={resendCooldown > 0 || loading}
                onClick={handleResendOtp}
                className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 disabled:text-slate-400 hover:underline"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {resendCooldown > 0
                  ? `Resend OTP in ${resendCooldown}s`
                  : "Resend OTP"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingOtp(null);
                  setOtpCode("");
                  setError(null);
                }}
                className="hover:underline"
              >
                Change {pendingOtp.channel}
              </button>
            </div>
          </form>
        ) : (
          <>
            {/* Three clearly distinguishable signup options */}
            <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 dark:bg-slate-900 p-1">
              <button
                type="button"
                onClick={() => {
                  setTab("email");
                  setError(null);
                }}
                className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs sm:text-sm font-semibold transition ${
                  tab === "email"
                    ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                <Mail className="h-4 w-4" />
                Continue with Email
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab("phone");
                  setError(null);
                }}
                className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs sm:text-sm font-semibold transition ${
                  tab === "phone"
                    ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                <Phone className="h-4 w-4" />
                Continue with Phone Number
              </button>
            </div>

            {tab === "email" ? (
              <form onSubmit={handleEmailSignup} className="space-y-4">
                {!providerFlags.emailOtpConfigured && (
                  <p className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/50 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                    Email OTP requires SMTP or Resend credentials configured in <code>.env</code>.
                  </p>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={emailName}
                    onChange={(e) => setEmailName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      type={showEmailPw ? "text" : "password"}
                      required
                      value={emailPassword}
                      onChange={(e) => setEmailPassword(e.target.value)}
                      placeholder="Min 8 chars, upper, lower & number"
                      className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 pr-10 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEmailPw((v) => !v)}
                      aria-label="Toggle password visibility"
                      className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                    >
                      {showEmailPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {emailPassword && (
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full transition-all ${emailStrength.color}`}
                          style={{ width: `${(emailStrength.score / 5) * 100}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-semibold text-slate-500">
                        {emailStrength.label}
                      </span>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Confirm Password
                  </label>
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 py-2.5 text-sm font-semibold text-white shadow-sm transition"
                >
                  {loading ? "Sending Email OTP..." : "Create Account & Send Email OTP"}
                </button>
              </form>
            ) : (
              <form onSubmit={handlePhoneSignup} className="space-y-4">
                {!providerFlags.smsOtpConfigured && (
                  <p className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/50 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                    Phone SMS OTP requires Twilio credentials configured in <code>.env</code>.
                  </p>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={phoneName}
                    onChange={(e) => setPhoneName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Phone Number
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={countryCode}
                      onChange={(e) => setCountryCode(e.target.value)}
                      aria-label="Country code"
                      className="w-40 shrink-0 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none"
                    >
                      {COUNTRY_CODES.map((c) => (
                        <option key={`${c.iso}-${c.code}`} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="tel"
                      required
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      placeholder="9876543210"
                      className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPhonePw ? "text" : "password"}
                      required
                      value={phonePassword}
                      onChange={(e) => setPhonePassword(e.target.value)}
                      placeholder="Min 8 chars, upper, lower & number"
                      className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 pr-10 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPhonePw((v) => !v)}
                      aria-label="Toggle password visibility"
                      className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                    >
                      {showPhonePw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {phonePassword && (
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full transition-all ${phoneStrength.color}`}
                          style={{ width: `${(phoneStrength.score / 5) * 100}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-semibold text-slate-500">
                        {phoneStrength.label}
                      </span>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 py-2.5 text-sm font-semibold text-white shadow-sm transition"
                >
                  {loading ? "Sending SMS OTP..." : "Create Account & Send SMS OTP"}
                </button>
              </form>
            )}

            {/* Divider */}
            <div className="relative py-1">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200 dark:border-slate-800" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-white/90 dark:bg-slate-950/90 px-3 text-slate-400">
                  Or continue with
                </span>
              </div>
            </div>

            {/* Option 3: Official Continue with Google + Apple */}
            <div className="space-y-2.5">
              <GoogleSignInButton from="signup" />

              <a
                href={apiUrl("/api/auth/apple")}
                className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-black hover:bg-neutral-900 dark:bg-white dark:hover:bg-slate-100 py-2.5 text-sm font-semibold text-white dark:text-black transition shadow-sm"
              >
                <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
                </svg>
                Continue with Apple
              </a>
            </div>
          </>
        )}

        <p className="text-center text-xs text-slate-500 dark:text-slate-400">
          Already have a Knowora account?{" "}
          <Link
            href="/login"
            className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
          >
            Log in
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-xl px-4 py-12 text-sm text-slate-500">
          Loading sign-up...
        </div>
      }
    >
      <SignupInner />
    </Suspense>
  );
}
