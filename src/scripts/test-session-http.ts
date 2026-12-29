import assert from "assert";
import { hashPassword } from "../lib/auth/crypto";
import { prisma } from "../lib/db";

async function run() {
  const email = `session.test.${Date.now()}@example.com`;
  const phone = `+9198${String(Date.now()).slice(-8)}`;
  const password = "Knowora@Session2026";

  const user = await prisma.user.create({
    data: {
      name: "Session Tester",
      email,
      emailVerified: true,
      phone,
      phoneVerified: true,
      isVerified: true,
      authProvider: "email",
      passwordHash: hashPassword(password),
    },
  });

  try {
    // 1. Login via Email + Password with Remember Session
    const loginRes = await fetch("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        method: "email",
        email,
        password,
        rememberMe: true,
      }),
    });
    assert.strictEqual(loginRes.status, 200, "Email login should return 200");
    const setCookies = loginRes.headers.getSetCookie
      ? loginRes.headers.getSetCookie()
      : [];
    const sessionCookie = setCookies.find((c) => c.startsWith("knowora_session="));
    assert.ok(sessionCookie, "Login must set HTTP-only knowora_session cookie");
    const cookieHeader = sessionCookie.split(";")[0];

    // 2. Verify Session Persistence across /api/auth/me
    const meRes = await fetch("http://localhost:3000/api/auth/me", {
      headers: { Cookie: cookieHeader },
    });
    assert.strictEqual(meRes.status, 200);
    const meJson = (await meRes.json()) as { user?: { id: string; email: string } };
    assert.strictEqual(meJson.user?.id, user.id, "Session must return authenticated user");
    console.log("PASS: Live HTTP Email Login + Session Persistence verified");

    // 3. Verify Wrong Password fails (HTTP 401)
    const badLogin = await fetch("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        method: "email",
        email,
        password: "WrongPassword123",
      }),
    });
    assert.strictEqual(badLogin.status, 401);
    console.log("PASS: Invalid password rejected (HTTP 401)");

    // 4. Verify Phone + Password Login works
    const phoneLogin = await fetch("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        method: "phone",
        countryCode: "+91",
        phoneNumber: phone.replace("+91", ""),
        password,
      }),
    });
    assert.strictEqual(phoneLogin.status, 200);
    console.log("PASS: Live HTTP Phone + Password Login verified");

    // 5. Verify Logout revokes server-side session in DB
    const logoutRes = await fetch("http://localhost:3000/api/auth/logout", {
      method: "POST",
      headers: { Cookie: cookieHeader },
    });
    assert.strictEqual(logoutRes.status, 200);

    // Replaying the old cookie MUST now return user: null because UserSession.revokedAt is set!
    const afterLogoutMe = await fetch("http://localhost:3000/api/auth/me", {
      headers: { Cookie: cookieHeader },
    });
    const afterJson = (await afterLogoutMe.json()) as { user: unknown };
    assert.strictEqual(
      afterJson.user,
      null,
      "Revoked session cookie must be rejected after logout"
    );
    console.log("PASS: Server-side session revocation on Logout verified");
  } finally {
    await prisma.user.delete({ where: { id: user.id } }).catch(() => {});
  }
}

run().catch((err) => {
  console.error("SESSION TEST FAILED:", err);
  process.exit(1);
});
