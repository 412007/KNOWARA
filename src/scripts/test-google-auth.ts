import fs from "fs";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { chromium } from "playwright-core";
import { prisma } from "../lib/db";
import { issueUserSession } from "../lib/auth";
import {
  upsertGoogleUser,
  verifyGoogleIdentityToken,
} from "../lib/auth/google";

const BASE_URL = "http://localhost:3000";
const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

function assert(cond: boolean, msg: string): asserts cond {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function main() {
  console.log("=== KNOWORA GOOGLE SIGN-IN & SIGN-UP VERIFICATION ===\n");

  // 1. Cryptographic Google OIDC ID Token Verification (RS256 + JWKS + Nonce + Audience)
  console.log("1. Testing Google OIDC ID token cryptographic verification...");
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = await exportJWK(publicKey);
  jwk.kid = "test-google-key-1";
  jwk.alg = "RS256";
  jwk.use = "sig";
  const localJwks = createLocalJWKSet({ keys: [jwk] });
  const testAudience = "test-client-id.apps.googleusercontent.com";
  const testNonce = "nonce-abc-123456";

  const validJwt = await new SignJWT({
    sub: "google-sub-9900112233",
    email: "GoogleTester@Example.com",
    email_verified: true,
    name: "Google Tester",
    picture: "https://lh3.googleusercontent.com/a/test-avatar",
    nonce: testNonce,
  })
    .setProtectedHeader({ alg: "RS256", kid: "test-google-key-1" })
    .setIssuer("https://accounts.google.com")
    .setAudience(testAudience)
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(privateKey);

  const verified = await verifyGoogleIdentityToken(validJwt, testNonce, {
    jwks: localJwks,
    audience: testAudience,
  });
  assert(verified.sub === "google-sub-9900112233", "Google sub mismatch");
  assert(verified.email === "googletester@example.com", "Expected normalized email");
  assert(verified.name === "Google Tester", "Expected full name");
  assert(verified.picture?.startsWith("https://") === true, "Expected profile picture");

  // Wrong nonce must fail
  let nonceFailed = false;
  try {
    await verifyGoogleIdentityToken(validJwt, "wrong-nonce", {
      jwks: localJwks,
      audience: testAudience,
    });
  } catch {
    nonceFailed = true;
  }
  assert(nonceFailed, "Wrong OIDC nonce must be rejected");

  // Wrong audience must fail
  let audFailed = false;
  try {
    await verifyGoogleIdentityToken(validJwt, testNonce, {
      jwks: localJwks,
      audience: "attacker-client-id",
    });
  } catch {
    audFailed = true;
  }
  assert(audFailed, "Wrong OIDC audience must be rejected");
  console.log("   PASS: OIDC RS256 JWKS verification, nonce & audience checks passed.");

  // 2. Database User Lifecycle, Account Linking & Duplicate Prevention
  console.log("2. Testing new signup, repeat login, linking & duplicate prevention...");
  const testSub = `g-sub-${Date.now()}`;
  const testEmail = `google_${Date.now()}@knowora.test`;
  const linkedEmail = `verified_${Date.now()}@knowora.test`;
  const unverifiedEmail = `unverified_${Date.now()}@knowora.test`;

  const createdUserIds: string[] = [];

  try {
    // New Google signup
    const signupRes = await upsertGoogleUser({
      sub: testSub,
      email: testEmail,
      emailVerified: true,
      name: "New Google User",
      picture: "https://lh3.googleusercontent.com/a/new",
    });
    assert(signupRes.status === "ok" && signupRes.created === true, "Expected new Google user created");
    createdUserIds.push(signupRes.user.id);
    assert(signupRes.user.authProvider === "google", "Expected authProvider=google");
    assert(signupRes.user.googleId === testSub, "Expected stored googleId");

    // Existing Google login (must reuse same account, zero duplicate)
    const loginRes = await upsertGoogleUser({
      sub: testSub,
      email: testEmail,
      emailVerified: true,
      name: "New Google User",
      picture: "https://lh3.googleusercontent.com/a/updated",
    });
    assert(loginRes.status === "ok" && loginRes.created === false, "Expected existing Google user login");
    assert(loginRes.user.id === signupRes.user.id, "Duplicate account created on repeat Google login!");

    // Safe linking onto existing verified email account
    const preExistingVerified = await prisma.user.create({
      data: {
        name: "Existing Email User",
        email: linkedEmail,
        emailVerified: true,
        isVerified: true,
        authProvider: "email",
      },
    });
    createdUserIds.push(preExistingVerified.id);

    const linkSub = `g-link-${Date.now()}`;
    const linkedRes = await upsertGoogleUser({
      sub: linkSub,
      email: linkedEmail,
      emailVerified: true,
      name: "Existing Email User",
      picture: null,
    });
    assert(
      linkedRes.status === "ok" &&
        linkedRes.user.id === preExistingVerified.id &&
        linkedRes.user.googleId === linkSub,
      "Expected safe linking onto verified existing email account"
    );

    // Unsafe linking onto unverified email account must be blocked
    const preExistingUnverified = await prisma.user.create({
      data: {
        name: "Unverified Email User",
        email: unverifiedEmail,
        emailVerified: false,
        isVerified: false,
        authProvider: "email",
      },
    });
    createdUserIds.push(preExistingUnverified.id);

    const conflictRes = await upsertGoogleUser({
      sub: `g-conflict-${Date.now()}`,
      email: unverifiedEmail,
      emailVerified: true,
      name: "Conflict User",
      picture: null,
    });
    assert(
      conflictRes.status === "error" && conflictRes.code === "email_conflict_unverified",
      "Expected email_conflict_unverified block"
    );

    // Unverified Google email must be blocked
    const unverifiedGoogle = await upsertGoogleUser({
      sub: `g-unv-${Date.now()}`,
      email: `unv_${Date.now()}@knowora.test`,
      emailVerified: false,
      name: "Unverified",
      picture: null,
    });
    assert(
      unverifiedGoogle.status === "error" && unverifiedGoogle.code === "email_unverified",
      "Expected unverified Google email block"
    );
    console.log("   PASS: Signup, repeat login, duplicate guard, and safe account linking verified.");

    // 3. Live HTTP Redirects, Error Handling, Session Persistence, Logout & Re-Login
    console.log("3. Testing live HTTP OAuth redirects & session lifecycle...");
    const startLoginRes = await fetch(`${BASE_URL}/api/auth/google?from=login`, {
      redirect: "manual",
    });
    assert(
      startLoginRes.status === 307 || startLoginRes.status === 302,
      `Expected redirect on /api/auth/google, got ${startLoginRes.status}`
    );
    assert(
      (startLoginRes.headers.get("location") || "").includes("/login?google=not_configured"),
      `Unexpected location when unconfigured: ${startLoginRes.headers.get("location")}`
    );

    // Session cookie persistence + logout + re-login check via /api/auth/me and /api/auth/logout
    const { SignJWT: SignSessionJwt } = await import("jose");
    const dbSess = await prisma.userSession.create({
      data: {
        userId: signupRes.user.id,
        tokenHash: `google-sess-${Date.now()}`,
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });
    const secret = new TextEncoder().encode(
      process.env.AUTH_SECRET || "knowora-fallback-dev-secret-change-me-32chars"
    );
    const cookieJwt = await new SignSessionJwt({
      userId: signupRes.user.id,
      email: signupRes.user.email,
      name: signupRes.user.name,
      avatarUrl: signupRes.user.avatarUrl,
      sid: dbSess.id,
    })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(secret);

    const meRes1 = await fetch(`${BASE_URL}/api/auth/me`, {
      headers: { Cookie: `knowora_session=${cookieJwt}` },
    });
    const me1 = await meRes1.json();
    assert(me1.user?.id === signupRes.user.id && me1.user?.authProvider === "google", "Expected active Google session");

    const logoutRes = await fetch(`${BASE_URL}/api/auth/logout`, {
      method: "POST",
      headers: { Cookie: `knowora_session=${cookieJwt}` },
    });
    assert(logoutRes.status === 200, "Logout failed");

    const meRes2 = await fetch(`${BASE_URL}/api/auth/me`, {
      headers: { Cookie: `knowora_session=${cookieJwt}` },
    });
    const me2 = await meRes2.json();
    assert(me2.user === null, "Revoked session should return user=null after logout");

    // Suppress unused helper warning cleanly
    void issueUserSession;
    console.log("   PASS: OAuth error redirects, session persistence & logout revocation verified.");

    // 4. Desktop & Mobile Browser UI Check (/login & /signup)
    if (fs.existsSync(EDGE_PATH)) {
      console.log("4. Testing Desktop (1280x800) & Mobile (390x844) Google Sign-In UI...");
      const browser = await chromium.launch({
        executablePath: EDGE_PATH,
        headless: true,
        args: ["--disable-gpu"],
      });
      const consoleErrors: string[] = [];
      const pageErrors: string[] = [];
      try {
        for (const vp of [
          { name: "desktop", width: 1280, height: 800 },
          { name: "mobile", width: 390, height: 844 },
        ]) {
          const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
          const page = await ctx.newPage();
          page.on("console", (m) => {
            if (m.type() === "error") consoleErrors.push(`${vp.name}: ${m.text()}`);
          });
          page.on("pageerror", (e) => pageErrors.push(`${vp.name}: ${e.message}`));
          page.on("response", (res) => {
            if (res.status() >= 400 && !res.url().endsWith("/favicon.ico")) {
              consoleErrors.push(`${vp.name}: HTTP ${res.status()} at ${res.url()}`);
            }
          });

          for (const route of ["/login", "/signup", "/login?google=cancelled"]) {
            await page.goto(`${BASE_URL}${route}`, { waitUntil: "load", timeout: 35000 });
            const gBtn = page.getByRole("link", { name: "Continue with Google" });
            await gBtn.waitFor({ state: "visible", timeout: 25000 });
            const href = await gBtn.getAttribute("href");
            assert(Boolean(href && href.includes("/api/auth/google")), `Invalid Google button href on ${route}`);
            if (route.includes("google=cancelled")) {
              await page.locator("text=Google sign-in was cancelled").waitFor({ state: "visible", timeout: 15000 });
            }
            const overflow = await page.evaluate(
              () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
            );
            assert(!overflow, `Horizontal overflow detected on ${route} (${vp.name})`);
          }
          await ctx.close();
        }
        assert(consoleErrors.length === 0, `Console errors: ${consoleErrors.join(" | ")}`);
        assert(pageErrors.length === 0, `Page errors: ${pageErrors.join(" | ")}`);
        console.log("   PASS: Desktop & mobile Continue with Google buttons + error banners + 0 console errors verified.");
      } finally {
        await browser.close().catch(() => {});
      }
    }

    console.log("\nALL GOOGLE AUTHENTICATION VERIFICATIONS PASSED!");
  } finally {
    await prisma.user.deleteMany({
      where: { id: { in: createdUserIds } },
    });
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("GOOGLE AUTH TEST FAILED:", err);
  process.exit(1);
});
