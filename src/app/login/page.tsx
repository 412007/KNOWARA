"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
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

type LoginMethod = "email" | "phone";
type LoginView = "password" | "otp" | "forgot" | "forgot_confirm";

function LoginInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const appleNotice = searchParams.get("apple");
  const googleNotice = searchParams.get("google") || searchParams.get("oauth");

  const [method, setMethod] = useState<LoginMethod>("email");
  const [view, setView] = useState<LoginView>("password");

  const [email, setEmail] = useState("");
  const [countryCode, setCountryCode] = useState("+91");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);

  const [otpCode, setOtpCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    apiFetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        if (d.user) {
          router.replace("/profile");
          return;
        }
      })
      .catch(() => {});
  }, [router]);

  useEffect(() => {
    if (appleNotice) {
      setError(
        appleNotice === "not_configured"
          ? "Sign in with Apple is not configured yet. Add APPLE_CLIENT_ID, APPLE_TEAM_ID, APPLE_KEY_ID, and APPLE_PRIVATE_KEY to .env."
          : `Apple Sign-In did not complete (${appleNotice}).`
      );
    }
  }, [appleNotice]);

  useEffect(() => {
    const msg = formatGoogleAuthError(googleNotice);
    if (msg) setError(msg);
  }, [googleNotice]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

  const sendOtp = async (purpose: "login" | "reset_password" | "signup") => {
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await apiFetch("/api/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: method,
          purpose,
          ...(method === "email" ? { email } : { countryCode, phoneNumber }),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not send verification code.");
        return false;
      }
      setResendCooldown(30);
      setInfoMsg(json.message);
      return true;
    } catch {
      setError("Network error while sending verification code.");
      return false;
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await apiFetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          method,
          ...(method === "email" ? { email } : { countryCode, phoneNumber }),
          password,
          rememberMe,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Login failed.");
        if (json.needsVerification) {
          setView("otp");
        }
        return;
      }
      router.push("/profile");
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  };

  const handleOtpLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: method,
          purpose: "login",
          code: otpCode,
          rememberMe,
          ...(method === "email" ? { email } : { countryCode, phoneNumber }),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "OTP verification failed.");
        return;
      }
      router.push("/profile");
    } catch {
      setError("Network error while verifying OTP.");
    } finally {
      setLoading(false);
    }
  };

  const handleForgotRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await sendOtp("reset_password");
    if (ok) setView("forgot_confirm");
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await apiFetch("/api/auth/password-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: method,
          ...(method === "email" ? { email } : { countryCode, phoneNumber }),
          code: otpCode,
          newPassword,
          confirmPassword: confirmNewPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Password reset failed.");
        return;
      }
      setInfoMsg(json.message);
      setOtpCode("");
      setNewPassword("");
      setConfirmNewPassword("");
      setView("password");
    } catch {
      setError("Network error while resetting password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl px-4 py-10 sm:py-14">
      <div className="glass-card rounded-3xl p-6 sm:p-8 space-y-6 animate-fade-up">
        <div className="text-center">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Sign in to Knowora
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Access your saved answers, search history, and research preferences.
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-3.5 text-xs sm:text-sm text-rose-800 dark:text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {infoMsg && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 p-3.5 text-xs sm:text-sm text-emerald-800 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{infoMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 dark:bg-slate-900 p-1">
          <button
            type="button"
            onClick={() => {
              setMethod("email");
              setError(null);
            }}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs sm:text-sm font-semibold transition ${
              method === "email"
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
              setMethod("phone");
              setError(null);
            }}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs sm:text-sm font-semibold transition ${
              method === "phone"
                ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            <Phone className="h-4 w-4" />
            Continue with Phone Number
          </button>
        </div>

        {/* Identifier inputs shared across password / OTP / forgot password */}
        {view === "password" && (
          <form onSubmit={handlePasswordLogin} className="space-y-4">
            {method === "email" ? (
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
            ) : (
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
            )}

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setView("forgot");
                    setError(null);
                  }}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Forgot Password?
                </button>
              </div>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
            </div>

            <div className="flex items-center justify-between text-xs">
              <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                Remember session (30 days)
              </label>

              <button
                type="button"
                onClick={async () => {
                  const ok = await sendOtp("login");
                  if (ok) setView("otp");
                }}
                className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                Sign in with OTP instead
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 py-2.5 text-sm font-semibold text-white shadow-sm transition"
            >
              {loading ? "Signing in..." : "Sign In"}
            </button>
          </form>
        )}

        {view === "otp" && (
          <form onSubmit={handleOtpLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                6-Digit Verification Code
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
                  placeholder="Enter OTP"
                  className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-10 pr-4 py-2.5 text-base tracking-widest font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || otpCode.length < 4}
              className="w-full rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 py-2.5 text-sm font-semibold text-white transition"
            >
              {loading ? "Verifying..." : "Verify & Sign In"}
            </button>

            <div className="flex items-center justify-between text-xs text-slate-500">
              <button
                type="button"
                disabled={resendCooldown > 0 || loading}
                onClick={() => sendOtp("login")}
                className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 disabled:text-slate-400 hover:underline"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {resendCooldown > 0 ? `Resend OTP in ${resendCooldown}s` : "Resend OTP"}
              </button>
              <button
                type="button"
                onClick={() => setView("password")}
                className="hover:underline"
              >
                Back to Password Login
              </button>
            </div>
          </form>
        )}

        {view === "forgot" && (
          <form onSubmit={handleForgotRequest} className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Enter your registered {method === "email" ? "email address" : "phone number"} to receive a password reset OTP.
            </p>
            {method === "email" ? (
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none"
              />
            ) : (
              <div className="flex gap-2">
                <select
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  className="w-40 shrink-0 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-xs sm:text-sm"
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
                  className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm"
                />
              </div>
            )}
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-2xl bg-blue-600 hover:bg-blue-700 py-2.5 text-sm font-semibold text-white transition"
            >
              {loading ? "Sending Reset OTP..." : "Send Password Reset Code"}
            </button>
            <button
              type="button"
              onClick={() => setView("password")}
              className="block w-full text-center text-xs text-slate-500 hover:underline"
            >
              Back to Sign In
            </button>
          </form>
        )}

        {view === "forgot_confirm" && (
          <form onSubmit={handlePasswordReset} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Reset Verification Code
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                placeholder="6-digit code"
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm tracking-widest font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                New Password
              </label>
              <input
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 8 chars, upper, lower & number"
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Confirm New Password
              </label>
              <input
                type="password"
                required
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-2xl bg-blue-600 hover:bg-blue-700 py-2.5 text-sm font-semibold text-white transition"
            >
              {loading ? "Resetting..." : "Reset Password"}
            </button>
          </form>
        )}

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

        <div className="space-y-2.5">
          <GoogleSignInButton from="login" />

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

        <p className="text-center text-xs text-slate-500 dark:text-slate-400">
          New to Knowora?{" "}
          <Link
            href="/signup"
            className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
          >
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-xl px-4 py-12 text-sm text-slate-500">
          Loading sign-in...
        </div>
      }
    >
      <LoginInner />
    </Suspense>
  );
}
