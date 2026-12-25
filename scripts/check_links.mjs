// Internal link & image check over the built `dist/` (issue #13, stage 5/5).
//
// Replaces the former `html-proofer ./_site --disable-external` CI step:
// scans every HTML file in `dist/` for local `href` / `src` targets and
// verifies each one resolves to a file in the build output (directory URLs
// like `/statistics/anova/` resolve to `statistics/anova/index.html`). Links
// to the site's own absolute origin are checked locally; other external
// URLs are skipped. Also confirms the root static files carried over from
// the Jekyll site are present in `dist/`.
//
//   node scripts/check_links.mjs        (or: npm run check:links)

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const distDir = path.join(repoRoot, 'dist');
const SITE_ORIGINS = ['https://blog.chukycheese.dev', 'https://chukycheese.github.io'];

/** Root files that must exist in dist/ after the cutover. */
const REQUIRED_FILES = [
  'CNAME',
  'index.html',
  '404.html',
  'feed.xml',
  'sitemap.xml',
  'robots.txt',
  'favicon.ico',
  'ads.txt',
  'googlee90b5295da6ab1d2.html',
  'assets/images/favicon.svg',
  'assets/images/favicon-32x32.png',
  'assets/images/apple-touch-icon.png',
  'images/chukycheese profile.jpeg',
];

if (!existsSync(distDir)) {
  console.error(`Link check FAILED: dist/ not found at ${distDir}. Run \`npm run build\` first.`);
  process.exit(1);
}

function walk(dir, results = []) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, results);
    else results.push(full);
  }
  return results;
}

function decodeEntities(value) {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Returns the on-disk target for a local path, or null when nothing matches. */
function resolveLocal(pathname) {
  const cleaned = safeDecode(pathname);
  const abs = path.join(distDir, cleaned);
  if (!abs.startsWith(distDir)) return null;

  if (cleaned.endsWith('/')) {
    const indexPath = path.join(abs, 'index.html');
    return existsSync(indexPath) ? indexPath : null;
  }
  if (existsSync(abs) && statSync(abs).isFile()) return abs;
  const dirIndex = path.join(abs, 'index.html');
  if (existsSync(dirIndex) && statSync(dirIndex).isFile()) return dirIndex;
  if (existsSync(`${abs}.html`)) return `${abs}.html`;
  return null;
}

const files = walk(distDir);
const htmlFiles = files.filter((f) => f.toLowerCase().endsWith('.html'));

const missing = [];
let checkedLinks = 0;

for (const file of htmlFiles) {
  const html = readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const relSource = path.relative(distDir, file);
  const dirOfFile = path.dirname(file);

  const attrRe = /\b(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  let match;
  while ((match = attrRe.exec(html)) !== null) {
    let target = decodeEntities((match[1] ?? match[2] ?? '').trim());
    if (!target) continue;
    if (/^(mailto:|tel:|javascript:|data:|blob:)/i.test(target)) continue;
    if (target.startsWith('#')) continue;

    if (/^https?:\/\//i.test(target)) {
      const matchedOrigin = SITE_ORIGINS.find((origin) => target.startsWith(origin));
      if (!matchedOrigin) continue; // external — skipped
      target = target.slice(matchedOrigin.length) || '/';
    } else if (/^\/\//.test(target)) {
      continue;
    }

    target = target.split('#')[0].split('?')[0];
    if (!target) continue;

    const pathname = target.startsWith('/')
      ? target
      : `/${path.relative(distDir, path.resolve(dirOfFile, target)).split(path.sep).join('/')}`;

    checkedLinks += 1;
    if (!resolveLocal(pathname)) {
      missing.push({ source: relSource, target });
    }
  }
}

const missingRequired = REQUIRED_FILES.filter((rel) => !existsSync(path.join(distDir, rel)));

if (missing.length > 0) {
  console.error(`Link check FAILED: ${missing.length} broken internal link(s)/image(s):`);
  for (const { source, target } of missing) console.error(`  - ${source} -> ${target}`);
}
if (missingRequired.length > 0) {
  console.error(`Link check FAILED: required files missing from dist/: ${missingRequired.join(', ')}`);
}

if (missing.length > 0 || missingRequired.length > 0) process.exit(1);

console.log(
  `Link check OK: ${checkedLinks} internal link(s)/image(s) across ${htmlFiles.length} HTML file(s) resolve in dist/; ${REQUIRED_FILES.length} required root files present.`
);
