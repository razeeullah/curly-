import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DERIVED = [480, 768, 1080, 1280];
const BASES = ['hero-v2', 'portrait-v2', 'landscape-v2', 'stage-v2', 'story-v2', 'camera-v2'];

// Every derivative advertised in markup must exist, and every sharp still must
// carry a srcset so phones never download a 1536px original.
const html = readFileSync(join(ROOT, 'index.html'), 'utf8');

for (const base of BASES) {
  for (const w of DERIVED) {
    const f = `assets/derived/${base}-${w}.webp`;
    assert.ok(existsSync(join(ROOT, f)), `missing derivative: ${f}`);
  }
  assert.ok(existsSync(join(ROOT, `assets/${base}.webp`)), `missing original: ${base}`);
}

let checked = 0;
for (const tag of html.match(/<img\b[^>]*>/g) || []) {
  const m = tag.match(/src="assets\/([a-z0-9-]+?)\.webp"/);
  if (!m || !BASES.includes(m[1])) continue;
  checked++;
  const base = m[1];
  assert.ok(/\bsrcset=/.test(tag), `sharp still without srcset: ${base}`);
  assert.ok(/\bsizes=/.test(tag), `sharp still without sizes: ${base}`);
  assert.ok(tag.includes(`assets/${base}.webp 1536w`), `original not the largest candidate: ${base}`);
  for (const w of DERIVED) {
    assert.ok(tag.includes(`assets/derived/${base}-${w}.webp ${w}w`), `srcset missing ${w}w for ${base}`);
  }
}
// Guards against responsive wiring silently disappearing. The exact count moves
// as sections are added or trimmed, so assert a floor, not a fixed number.
assert.ok(checked >= 40, `expected 40+ responsive stills, found ${checked}`);

// The LCP preload must advertise the same candidates as the hero image.
assert.ok(/imagesrcset="[^"]*hero-v2-1280\.webp 1280w/.test(html), 'hero preload missing imagesrcset');

// Internal derivatives must never leak into the editable image catalogue.
assert.ok(!/assets\/derived\//.test(html.match(/<script id="portfolioData"[^>]*>[\s\S]*?<\/script>/)?.[0] || ''), 'derived leaked into portfolio data');

console.log(`PASS: ${checked} responsive stills, ${BASES.length * DERIVED.length} derivatives present, preload aligned and derivatives excluded from editable content.`);

// The Netlify server-rendered path must keep the same tiers, and must never
// invent derivatives for an uploaded /media/ image that has none.
const { renderHome } = await import('../lib/online-render.mjs');
const data = JSON.parse(readFileSync(join(ROOT, 'dist/content/public.json'), 'utf8'));
if (!data.projects.length) throw new Error('dist content has no projects; run npm run build first');
const served = renderHome(readFileSync(join(ROOT, 'dist/index.html'), 'utf8'), data);
const servedSets = (served.match(/srcset=/g) || []).length;
assert.ok(servedSets >= 40, `server-rendered home lost responsive tiers: ${servedSets}`);
for (const p of data.projects) {
  if (!BASES.includes(p.src.replace('assets/', '').replace('.webp', ''))) continue;
  const file = p.src.split('/').pop();
  const base = file.replace('.webp', '');
  assert.ok(served.includes(`assets/derived/${base}-1280.webp 1280w`), `served card missing tiers: ${base}`);
}
const uploaded = structuredClone(data);
uploaded.projects[0].src = '/media/00000000-0000-0000-0000-000000000000.webp';
assert.ok(!/srcset="assets\/derived/.test(renderHome(readFileSync(join(ROOT, 'dist/index.html'), 'utf8'), uploaded).match(/src="\/media\/[^"]+"[^>]*/)?.[0] || ''), 'uploaded image must not invent derivatives');
console.log(`PASS: server-rendered home keeps ${servedSets} responsive tiers and leaves uploads untouched.`);
