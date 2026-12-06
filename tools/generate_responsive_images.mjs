#!/usr/bin/env node
/* Generates responsive WebP derivatives for the sharp illustrative stills.
   Uses headless Chromium's encoder so no extra image dependency is required.
   Originals stay the largest srcset candidate; only smaller widths are produced. */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/* Resolve Playwright from a local install or an npx cache so this dev tool
   runs without adding a permanent browser dependency to the shipped site. */
function loadChromium() {
  const candidates = [join(ROOT, 'node_modules', 'playwright', 'index.mjs')];
  const npx = join(process.env.HOME || '', '.npm', '_npx');
  if (existsSync(npx)) {
    for (const dir of readdirSync(npx)) candidates.push(join(npx, dir, 'node_modules', 'playwright', 'index.mjs'));
  }
  for (const file of candidates) {
    if (existsSync(file)) return import(pathToFileURL(file).href).then(m => m.chromium);
  }
  throw new Error('Playwright is required to regenerate derivatives. Run: npm i -D playwright');
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'assets', 'derived');
const WIDTHS = [480, 768, 1080, 1280];
const QUALITY = 82;
const SOURCES = ['hero-v2', 'portrait-v2', 'landscape-v2', 'stage-v2', 'story-v2', 'camera-v2'];

export async function generate(widths = WIDTHS) {
  mkdirSync(OUT, { recursive: true });
  const chromium = await loadChromium();
  const browser = await chromium.launch();
  const page = await (await browser.newContext()).newPage();
  const written = [];
  for (const name of SOURCES) {
    const file = join(ROOT, 'assets', `${name}.webp`);
    const b64 = readFileSync(file).toString('base64');
    const results = await page.evaluate(async ({ b64, widths, q }) => {
      const img = new Image();
      img.src = 'data:image/webp;base64,' + b64;
      await img.decode();
      const out = [];
      for (const w of widths) {
        if (w >= img.width) continue;               // never upscale
        const c = document.createElement('canvas');
        c.width = w;
        c.height = Math.round(img.height * w / img.width);
        const ctx = c.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, c.width, c.height);
        const blob = await new Promise(r => c.toBlob(r, 'image/webp', q));
        const dataUrl = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
        out.push({ w, h: c.height, b64: dataUrl.split(',')[1] });
      }
      return out;
    }, { b64, widths, q: QUALITY });
    for (const r of results) {
      const dest = join(OUT, `${name}-${r.w}.webp`);
      writeFileSync(dest, Buffer.from(r.b64, 'base64'));
      written.push({ file: `assets/derived/${name}-${r.w}.webp`, w: r.w, h: r.h });
    }
  }
  await browser.close();
  return written;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  generate().then(w => console.log(`Generated ${w.length} derivatives in assets/derived/.`)).catch(e => { console.error(e.message); process.exit(1); });
}
