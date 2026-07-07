import { chromium } from "playwright";
import { mkdir, rename } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";

const root = process.cwd();
const proofDir = path.join(root, "proof");
await mkdir(proofDir, { recursive: true });

const viteBin = path.join(root, "node_modules", "vite", "bin", "vite.js");
const server = spawn(process.execPath, [viteBin, "preview", "--host", "127.0.0.1", "--port", "4173"], { cwd: root, stdio: "ignore" });
for (let i = 0; i < 80; i++) {
  try {
    const response = await fetch("http://127.0.0.1:4173/");
    if (response.ok) break;
  } catch {
    await new Promise(resolve => setTimeout(resolve, 125));
  }
  if (i === 79) throw new Error("preview server did not start");
}

const browser = await chromium.launch({ args: ["--no-sandbox"] });
async function shot(name, query = "") {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("console", msg => { if (msg.type() === "error") errors.push(msg.text()); });
  page.on("pageerror", err => errors.push(err.message));
  await page.goto(`http://127.0.0.1:4173/${query}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(proofDir, name) });
  await page.close();
  if (errors.length) throw new Error(`${name} console errors:\n${errors.join("\n")}`);
}

await shot("title.png");
await shot("gameplay.png", "?proof=gameplay");
await shot("game-over.png", "?proof=gameover");

const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  deviceScaleFactor: 1,
  recordVideo: { dir: proofDir, size: { width: 1280, height: 720 } }
});
const page = await context.newPage();
await page.goto("http://127.0.0.1:4173/?proof=gravity", { waitUntil: "networkidle" });
await page.waitForTimeout(3600);
const video = await page.video();
await page.close();
await context.close();
await rename(await video.path(), path.join(proofDir, "gravity.webm"));
await browser.close();
server.kill();
