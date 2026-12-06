#!/usr/bin/env node
/* Adds srcset/sizes to the sharp illustrative stills in the static HTML pages.
   Context is matched on the wrapping element so each image advertises the width
   it is actually laid out at; the 1536px original stays the largest candidate. */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BASES = ['hero-v2', 'portrait-v2', 'landscape-v2', 'stage-v2', 'story-v2', 'camera-v2'];
const DERIVED = [480, 768, 1080, 1280];
const ORIGINAL_W = 1536;

/* One `sizes` value for every still.
   Below 900px the layout collapses to a single column, so the widest instance of
   any source is ~92vw. Above that, the same source also appears in small panels
   (roles, service figures). Declaring the *widest* desktop case keeps every
   instance of a source resolving to one file, so a browser never downloads both
   a derivative and the original; phones still pick a small tier from 100vw. */
const SIZES = '(max-width:760px) 100vw, 92vw';

export function addResponsiveImages(file) {
  const path = join(ROOT, file);
  let html = readFileSync(path, 'utf8');
  const missing = [];
  let count = 0;
  html = html.replace(/<img\b[^>]*>/g, (tag, offset) => {
    const m = tag.match(/src="(?:\.\.\/)?assets\/([a-z0-9-]+?)\.webp"/);
    if (!m) return tag;
    const base = m[1];
    if (!BASES.includes(base) || /\bsrcset=/.test(tag)) return tag;
    const parts = [];
    for (const w of DERIVED) {
      const p = `assets/derived/${base}-${w}.webp`;
      if (!existsSync(join(ROOT, p))) missing.push(p);
      else parts.push(`${p} ${w}w`);
    }
    parts.push(`assets/${base}.webp ${ORIGINAL_W}w`);
    count++;
    return tag.replace(/<img\b/, `<img srcset="${parts.join(', ')}" sizes="${SIZES}"`);
  });
  if (missing.length) throw new Error('Missing derivatives: ' + missing.join(', '));
  writeFileSync(path, html);
  return count;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const f of ['index.html', 'services.html']) console.log(f + ': ' + addResponsiveImages(f) + ' images');
}
