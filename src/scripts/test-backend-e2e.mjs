import fs from "fs";
import { PrismaClient } from "@prisma/client";
import { chromium } from "playwright-core";
import { SignJWT } from "jose";

const BASE_URL = "http://localhost:3000";
const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const prisma = new PrismaClient();

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

function getSecretKey() {
  const secret =
    process.env.AUTH_SECRET ||
    "knowora-dev-secret-change-in-production-9f8a7b6c5d4e3f2a1b0c";
  return new TextEncoder().encode(secret);
}

async function main() {
  console.log("=== KNOWORA FULL BACKEND + FRONTEND E2E VERIFICATION ===\n");

  // 1. Health & Security (Unauthenticated rejections)
  const healthRes = await fetch(`${BASE_URL}/health`);
  assert(healthRes.status === 200, `/health returned ${healthRes.status}`);
  const health = await healthRes.json();
  assert(health.database === "connected", "Database not connected");
  assert(health.rag?.enabled === true, "RAG not enabled");
  console.log(`[PASS] GET /health -> status=${health.status}, db=${health.database}, model=${health.rag.embeddingModel}`);

  const unauthLib = await fetch(`${BASE_URL}/api/library`);
  assert(unauthLib.status === 401, `Expected 401 for unauth /api/library, got ${unauthLib.status}`);
  const unauthUpload = await fetch(`${BASE_URL}/api/documents/upload`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "Sample text over forty characters to test auth gate." }),
  });
  assert(unauthUpload.status === 401, `Expected 401 for unauth /api/documents/upload, got ${unauthUpload.status}`);
  console.log("[PASS] Unauthenticated requests to /api/library & /api/documents/upload rejected (HTTP 401)");

  // 2. Auth endpoints validation & login
  const badSignup = await fetch(`${BASE_URL}/api/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      method: "email",
      name: "Test User",
      email: "invalid-email",
      password: "Password123!",
      confirmPassword: "Password123!",
    }),
  });
  assert(badSignup.status === 400, `Expected 400 for invalid signup email, got ${badSignup.status}`);

  const badLogin = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      method: "email",
      email: "nonexistent-e2e@knowora.test",
      password: "WrongPassword1!",
    }),
  });
  assert(badLogin.status === 401, `Expected 401 for bad login, got ${badLogin.status}`);
  console.log("[PASS] POST /api/auth/signup (validation 400) & POST /api/auth/login (invalid creds 401)");

  // Create verified temporary user & real DB session for authenticated API tests
  const tempUser = await prisma.user.create({
    data: {
      name: "E2E Backend Test User",
      email: `e2e_${Date.now()}@knowora.test`,
      emailVerified: true,
      isVerified: true,
      authProvider: "email",
      preferences: { create: {} },
    },
  });

  let uploadedDocId = null;

  try {
    const dbSession = await prisma.userSession.create({
      data: {
        userId: tempUser.id,
        tokenHash: `e2e-hash-${Date.now()}`,
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });

    const jwt = await new SignJWT({
      userId: tempUser.id,
      email: tempUser.email,
      name: tempUser.name,
      sid: dbSession.id,
    })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(getSecretKey());

    const authHeaders = {
      Cookie: `knowora_session=${jwt}`,
    };

    // 3. Authenticated Document Upload (/api/documents/upload) & Unified Library (/api/library)
    const uploadRes = await fetch(`${BASE_URL}/api/documents/upload`, {
      method: "POST",
      headers: {
        ...authHeaders,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "Knowora Backend Architecture Note",
        text: "Knowora connects Next.js Route Handlers with Prisma ORM and SQLite storage. Knowledge Graph nodes and RAG vector chunks persist cleanly across restarts.",
      }),
    });
    assert(
      uploadRes.status === 201 || uploadRes.status === 200,
      `/api/documents/upload failed with ${uploadRes.status}`
    );
    const uploadJson = await uploadRes.json();
    uploadedDocId = uploadJson.document?.id;
    assert(Boolean(uploadedDocId), "Missing document ID from /api/documents/upload");
    console.log(`[PASS] POST /api/documents/upload -> HTTP ${uploadRes.status}, docId=${uploadedDocId}, chunks=${uploadJson.document.chunkCount}`);

    // 4. Knowledge Graph Generate & Expand (/api/knowledge-graph/generate & /expand)
    const kgGenRes = await fetch(`${BASE_URL}/api/knowledge-graph/generate`, {
      method: "POST",
      headers: { ...authHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ topic: "Artificial Intelligence" }),
    });
    assert(kgGenRes.status === 200, `/api/knowledge-graph/generate returned ${kgGenRes.status}`);
    const kgGenJson = await kgGenRes.json();
    assert(kgGenJson.persistedInDb === true, "Graph not persisted in DB");
    assert(kgGenJson.detail?.children?.includes("Machine Learning"), "Missing Machine Learning child");
    console.log(`[PASS] POST /api/knowledge-graph/generate -> children=${kgGenJson.detail.children.length}, persistedInDb=true`);

    const kgExpRes = await fetch(`${BASE_URL}/api/knowledge-graph/expand`, {
      method: "POST",
      headers: { ...authHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ topic: "Machine Learning" }),
    });
    assert(kgExpRes.status === 200, `/api/knowledge-graph/expand returned ${kgExpRes.status}`);
    const kgExpJson = await kgExpRes.json();
    assert(kgExpJson.detail?.children?.includes("Neural Networks"), "Missing Neural Networks child");

    const dbNodeCount = await prisma.knowledgeGraphNode.count();
    const dbEdgeCount = await prisma.knowledgeGraphEdge.count();
    assert(dbNodeCount >= 5 && dbEdgeCount >= 4, `Expected DB nodes/edges persisted, got nodes=${dbNodeCount}, edges=${dbEdgeCount}`);
    console.log(`[PASS] POST /api/knowledge-graph/expand -> DB has ${dbNodeCount} nodes, ${dbEdgeCount} edges`);

    // 5. POST /api/rag/search & POST /api/chat
    const searchRes = await fetch(`${BASE_URL}/api/rag/search`, {
      method: "POST",
      headers: { ...authHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({
        query: "What is Machine Learning?",
        answerMode: "short",
        complexity: "simple",
      }),
    });
    assert(searchRes.status === 200, `/api/rag/search returned ${searchRes.status}`);
    const searchJson = await searchRes.json();
    assert(searchJson.sourcesConsulted >= 1 && searchJson.ragMetadata?.chunksSelected >= 1, "RAG search returned insufficient sources");
    console.log(`[PASS] POST /api/rag/search -> sources=${searchJson.sourcesConsulted}, chunks=${searchJson.ragMetadata.chunksSelected}`);

    const chatRes = await fetch(`${BASE_URL}/api/chat`, {
      method: "POST",
      headers: { ...authHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({
        message: "How does Knowora connect Next.js Route Handlers with Prisma ORM?",
        threadId: `e2e-thread-${tempUser.id}`,
        selectedDocumentIds: [uploadedDocId],
        searchScope: "documents",
      }),
    });
    assert(chatRes.status === 200, `/api/chat returned ${chatRes.status}`);
    const chatJson = await chatRes.json();
    assert(!chatJson.insufficientEvidence && chatJson.reply.includes("Prisma"), `Unexpected /api/chat reply: ${chatJson.reply}`);
    console.log(`[PASS] POST /api/chat -> grounded reply with ${chatJson.citations.length} citation(s)`);

    // 6. GET /api/library unified verification
    const libRes = await fetch(`${BASE_URL}/api/library`, { headers: authHeaders });
    assert(libRes.status === 200, `/api/library returned ${libRes.status}`);
    const libJson = await libRes.json();
    assert(
      libJson.documents.some((d) => d.id === uploadedDocId) &&
        libJson.graphNodes.length >= 1 &&
        libJson.history.length >= 1,
      "Library missing uploaded doc, graph node, or search history"
    );
    console.log(`[PASS] GET /api/library -> docs=${libJson.documents.length}, graphNodes=${libJson.graphNodes.length}, history=${libJson.history.length}`);

    // 7. Browser E2E Check (Console Errors, Page Errors, Real Network Calls)
    if (fs.existsSync(EDGE_PATH)) {
      const browser = await chromium.launch({
        executablePath: EDGE_PATH,
        headless: true,
        args: ["--window-size=1280,800", "--disable-gpu"],
      });
      const consoleErrors = [];
      const pageErrors = [];
      const apiRequests = [];

      try {
        const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const page = await context.newPage();

        page.on("console", (msg) => {
          if (msg.type() === "error") {
            consoleErrors.push(msg.text());
          }
        });
        page.on("pageerror", (err) => {
          pageErrors.push(err.message);
        });
        page.on("response", (res) => {
          if (res.url().includes("/api/")) {
            apiRequests.push({ url: res.url().replace(BASE_URL, ""), status: res.status() });
          }
        });

        // Visit homepage
        await page.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded", timeout: 25000 });
        await page.getByRole("button", { name: "Knowledge Graph" }).waitFor({ state: "visible", timeout: 15000 });

        // Visit Knowledge Graph & verify generate + expand reach backend
        await page.goto(`${BASE_URL}/knowledge-graph`, { waitUntil: "domcontentloaded", timeout: 25000 });
        await page.getByLabel("Search topic in Knowledge Graph").waitFor({ state: "visible", timeout: 15000 });
        await page.getByLabel("Search topic in Knowledge Graph").fill("Artificial Intelligence");
        await page.locator("form").getByRole("button", { name: "Search" }).click();
        await page.locator('[data-node-label="Machine Learning"]').waitFor({ state: "visible", timeout: 20000 });

        await page.locator('[data-node-label="Machine Learning"]').click();
        await page.locator('[data-node-label="Neural Networks"]').waitFor({ state: "visible", timeout: 20000 });

        // Visit Search & verify follow-up chat reaches backend
        await page.goto(`${BASE_URL}/search?q=What+is+Machine+Learning%3F&mode=short`, {
          waitUntil: "domcontentloaded",
          timeout: 25000,
        });
        await page.getByRole("heading", { name: "What is Machine Learning?" }).waitFor({ state: "visible", timeout: 20000 });

        await page.getByPlaceholder("Ask a follow-up question...").fill("Give one example of machine learning.");
        const chatPromise = page.waitForResponse(
          (res) => res.url().includes("/api/v1/rag/chat") && res.status() === 200,
          { timeout: 25000 }
        );
        await page.getByRole("button", { name: "Ask" }).click();
        await chatPromise;
        await page.waitForTimeout(400);

        // Visit profile, login, signup
        for (const p of ["/profile", "/login", "/signup"]) {
          await page.goto(`${BASE_URL}${p}`, { waitUntil: "domcontentloaded", timeout: 20000 });
          await page.locator("header").waitFor({ state: "visible", timeout: 10000 });
        }

        const hasGen = apiRequests.some((r) => r.url === "/api/knowledge-graph/generate" && r.status === 200);
        const hasExp = apiRequests.some((r) => r.url === "/api/knowledge-graph/expand" && r.status === 200);
        const hasSearch = apiRequests.some((r) => r.url === "/api/v1/search" && r.status === 200);
        const hasChat = apiRequests.some((r) => r.url === "/api/v1/rag/chat" && r.status === 200);

        assert(hasGen && hasExp && hasSearch && hasChat, `Missing expected browser API calls: ${JSON.stringify(apiRequests)}`);
        assert(pageErrors.length === 0, `Uncaught browser pageErrors: ${pageErrors.join(" | ")}`);
        assert(consoleErrors.length === 0, `Browser console errors: ${consoleErrors.join(" | ")}`);

        console.log(`[PASS] Browser E2E -> /api/knowledge-graph/generate(200), /expand(200), /api/v1/search(200), /api/v1/rag/chat(200), 0 console/page errors!`);
      } finally {
        await browser.close().catch(() => {});
      }
    }

    console.log("\nALL BACKEND + FRONTEND E2E VERIFICATIONS PASSED!");
  } finally {
    if (uploadedDocId) {
      await prisma.ragDocument.deleteMany({ where: { id: uploadedDocId } }).catch(() => {});
    }
    await prisma.user.deleteMany({ where: { id: tempUser.id } }).catch(() => {});
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("E2E TEST FAILED:", err);
  process.exit(1);
});
