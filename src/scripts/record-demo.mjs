import fs from "fs";
import path from "path";
import { execFileSync, spawnSync } from "child_process";
import { chromium } from "playwright-core";

const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const FFMPEG_PATH = path.join(
  process.env.LOCALAPPDATA || "",
  "Programs",
  "ffmpeg-npm",
  "package",
  "ffmpeg.exe"
);

function probeDurationSeconds(filePath) {
  const res = spawnSync(FFMPEG_PATH, ["-i", filePath, "-f", "null", "-"], {
    encoding: "utf8",
  });
  const stderr = res.stderr || "";
  const timeMatches = [...stderr.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
  if (timeMatches.length > 0) {
    const m = timeMatches[timeMatches.length - 1];
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  }
  const durMatch = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (durMatch) {
    return Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3]);
  }
  return 0;
}

function detectLeadingWhiteEnd(filePath) {
  const res = spawnSync(
    FFMPEG_PATH,
    [
      "-i",
      filePath,
      "-vf",
      "negate,blackdetect=d=0.05:pic_th=0.98:pix_th=0.04",
      "-f",
      "null",
      "-",
    ],
    { encoding: "utf8" }
  );
  const stderr = res.stderr || "";
  const m = stderr.match(/black_start:0(?:\.0+)?\s+black_end:(\d+(?:\.\d+)?)/);
  if (m) {
    return Math.max(0, Number(m[1]) - 0.1);
  }
  return 0;
}

const BASE_URL = "http://localhost:3000";
const TMP_VIDEO_DIR = path.join(process.cwd(), ".demo-recording-tmp");
const OUTPUT_MP4 = path.join(process.cwd(), "knowora-knowledge-graph-demo.mp4");
const FINAL_FRAME_PNG = path.join(process.cwd(), ".demo-recording-tmp", "frame-check.png");

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function moveCursorSmooth(page, from, to, steps = 28, durationMs = 700) {
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    // Ease in-out cubic for natural human mouse motion
    const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const x = from.x + (to.x - from.x) * ease;
    const y = from.y + (to.y - from.y) * ease;
    await page.mouse.move(x, y);
    await sleep(durationMs / steps);
  }
  return to;
}

async function getCenter(locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("Element boundingBox not found");
  return {
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
  };
}

async function main() {
  if (!fs.existsSync(EDGE_PATH)) {
    throw new Error(`Microsoft Edge not found at ${EDGE_PATH}`);
  }
  if (!fs.existsSync(FFMPEG_PATH)) {
    throw new Error(`ffmpeg.exe not found at ${FFMPEG_PATH}`);
  }

  fs.rmSync(TMP_VIDEO_DIR, { recursive: true, force: true });
  fs.mkdirSync(TMP_VIDEO_DIR, { recursive: true });

  // Warm up API endpoints so live recording runs smoothly without cold-start stalls
  await fetch(`${BASE_URL}/api/v1/knowledge-graph?q=Artificial%20Intelligence`).catch(() => {});
  await fetch(`${BASE_URL}/api/v1/knowledge-graph?q=Machine%20Learning`).catch(() => {});
  await fetch(`${BASE_URL}/api/v1/knowledge-graph?q=Neural%20Networks`).catch(() => {});

  const browser = await chromium.launch({
    executablePath: EDGE_PATH,
    headless: true,
    args: ["--window-size=1920,1080", "--disable-gpu"],
  });

  try {
    console.log("Warming up Next.js pages...");
    const warmCtx = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
    });
    const warmPage = await warmCtx.newPage();
    await warmPage.goto(BASE_URL, { waitUntil: "load", timeout: 20000 });
    await warmPage
      .getByRole("button", { name: "Knowledge Graph" })
      .waitFor({ state: "visible", timeout: 15000 });
    await warmPage.goto(`${BASE_URL}/knowledge-graph`, {
      waitUntil: "load",
      timeout: 20000,
    });
    await warmPage
      .getByLabel("Search topic in Knowledge Graph")
      .waitFor({ state: "visible", timeout: 15000 });
    await warmCtx.close();

    console.log("Starting recorded 1920x1080 context...");

  // Recorded 1920x1080 context
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
    recordVideo: {
      dir: TMP_VIDEO_DIR,
      size: { width: 1920, height: 1080 },
    },
  });

  // Inject clean OS-style pointer + click ripple strictly for the demo capture
  await context.addInitScript(() => {
    window.addEventListener("DOMContentLoaded", () => {
      if (document.getElementById("knowora-demo-cursor")) return;
      const cursor = document.createElement("div");
      cursor.id = "knowora-demo-cursor";
      cursor.style.cssText =
        "position:fixed;top:-40px;left:-40px;width:22px;height:22px;pointer-events:none;z-index:999999;transform:translate(-2px,-2px);transition:transform 0.04s linear;";
      cursor.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M4 2L20 11.5L12.5 13.5L9.5 21L4 2Z" fill="#0f172a" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
      document.body.appendChild(cursor);

      window.addEventListener("mousemove", (e) => {
        cursor.style.left = `${e.clientX}px`;
        cursor.style.top = `${e.clientY}px`;
      });

      window.addEventListener("mousedown", (e) => {
        const ripple = document.createElement("div");
        ripple.style.cssText = `position:fixed;left:${e.clientX}px;top:${e.clientY}px;width:16px;height:16px;border-radius:9999px;border:2px solid #2563eb;pointer-events:none;z-index:999998;transform:translate(-50%,-50%) scale(0.5);opacity:0.9;transition:transform 0.38s ease-out,opacity 0.38s ease-out;`;
        document.body.appendChild(ripple);
        requestAnimationFrame(() => {
          ripple.style.transform = "translate(-50%,-50%) scale(2.2)";
          ripple.style.opacity = "0";
        });
        setTimeout(() => ripple.remove(), 420);
      });
    });
  });

  const page = await context.newPage();
  const startTime = Date.now();
  const elapsed = () => ((Date.now() - startTime) / 1000).toFixed(1);

  let pos = { x: 960, y: 540 };

  // SCENE 1 (0-5s): Open Homepage -> click Knowledge Graph
  console.log("Scene 1: opening homepage...");
  await page.goto(BASE_URL, { waitUntil: "load", timeout: 20000 });
  await page.evaluate(() => localStorage.setItem("knowora_theme", "light"));
  const kgBtn = page.getByRole("button", { name: "Knowledge Graph" });
  await kgBtn.waitFor({ state: "visible", timeout: 15000 });
  await sleep(2200);
  const kgPos = await getCenter(kgBtn);
  pos = await moveCursorSmooth(page, pos, kgPos, 28, 900);
  await page.mouse.click(pos.x, pos.y);
  await page.waitForURL("**/knowledge-graph", { timeout: 10000 });
  await sleep(800);
  console.log(`[t=${elapsed()}s] Scene 1 complete`);

  // SCENE 2 (5-10s): Type "Artificial Intelligence" and click Search
  const input = page.getByLabel("Search topic in Knowledge Graph");
  const inputPos = await getCenter(input);
  pos = await moveCursorSmooth(page, pos, inputPos, 24, 700);
  await page.mouse.click(pos.x, pos.y);
  await page.keyboard.type("Artificial Intelligence", { delay: 65 });
  const searchBtn = page
    .locator("form")
    .getByRole("button", { name: "Search" });
  const searchPos = await getCenter(searchBtn);
  pos = await moveCursorSmooth(page, pos, searchPos, 20, 650);
  await page.mouse.click(pos.x, pos.y);
  console.log(`[t=${elapsed()}s] Scene 2 complete`);

  // SCENE 3 (10-17s): Wait for AI Knowledge Graph nodes & show connected topics
  await page
    .locator('[data-node-label="Machine Learning"]')
    .waitFor({ state: "visible", timeout: 12000 });
  await sleep(5200);
  console.log(`[t=${elapsed()}s] Scene 3 complete`);

  // SCENE 4 (17-23s): Move naturally and click Machine Learning -> expand 4 sub-concepts
  const mlNode = page.locator('[data-node-label="Machine Learning"]');
  const mlPos = await getCenter(mlNode);
  pos = await moveCursorSmooth(page, pos, mlPos, 28, 900);
  await page.mouse.click(pos.x, pos.y);
  await page
    .locator('[data-node-label="Neural Networks"]')
    .waitFor({ state: "visible", timeout: 10000 });
  await sleep(4200);
  console.log(`[t=${elapsed()}s] Scene 4 complete`);

  // SCENE 5 (23-27s): Click Neural Networks -> show Definition, Explanation, Examples, Related, Sources
  const nnNode = page.locator('[data-node-label="Neural Networks"]');
  const nnPos = await getCenter(nnNode);
  pos = await moveCursorSmooth(page, pos, nnPos, 28, 850);
  await page.mouse.click(pos.x, pos.y);
  await page
    .locator("aside h2", { hasText: "Neural Networks" })
    .waitFor({ state: "visible", timeout: 10000 });
  await sleep(1800);
  // Subtle natural scroll to show Source References cleanly
  await page.mouse.wheel(0, 140);
  await sleep(1600);
  console.log(`[t=${elapsed()}s] Scene 5 complete`);

  // SCENE 6 (27-30s): Frame complete Knowledge Graph + KNOWORA branding
  await page.mouse.wheel(0, -140);
  pos = await moveCursorSmooth(page, pos, { x: 420, y: 420 }, 24, 700);
  await page.screenshot({ path: FINAL_FRAME_PNG });
  await sleep(2200);
  console.log(`[t=${elapsed()}s] Scene 6 complete`);

  const videoObj = page.video();
  await context.close();
  await browser.close();

  const rawWebm = await videoObj.path();
  console.log("Raw recording saved:", rawWebm);

  // Probe true decoded duration & trim any initial about:blank white frames
  const rawDuration = probeDurationSeconds(rawWebm) || 30;
  const trimStart = detectLeadingWhiteEnd(rawWebm);
  const activeDuration = Math.max(5, rawDuration - trimStart);
  console.log(
    `Raw WebM duration: ${rawDuration.toFixed(2)}s, blankLeadEnd=${trimStart.toFixed(2)}s, active=${activeDuration.toFixed(2)}s`
  );

  const speedFactor = 30.0 / activeDuration;

  execFileSync(
    FFMPEG_PATH,
    [
      "-y",
      "-i",
      rawWebm,
      "-vf",
      `trim=start=${trimStart.toFixed(3)},setpts=${speedFactor.toFixed(5)}*(PTS-STARTPTS),scale=1920:1080:flags=lanczos`,
      "-r",
      "30",
      "-t",
      "30",
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "18",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      OUTPUT_MP4,
    ],
    { stdio: "inherit" }
  );

    const finalDur = probeDurationSeconds(OUTPUT_MP4).toFixed(2);
    console.log(`Final MP4 ready: ${OUTPUT_MP4} (duration=${finalDur}s)`);
  } finally {
    await browser.close().catch(() => {});
  }
}

main().catch((err) => {
  console.error("DEMO RECORDING FAILED:", err);
  process.exit(1);
});
