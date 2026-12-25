// URL parity check (issue #13, stage 2/5).
//
// Verifies that every HTML route captured in the Stage 1 snapshot
// `docs/migration-url-inventory.json` exists in the Astro build output
// (`dist/`). Runs after `npm run build`, locally and in CI (`astro-smoke`).
//
//   posts        /:categories/:title/        -> dist/<cats>/<slug>/index.html
//   notes        /notes/:path/               -> dist/notes/<id>/index.html
//   archives     /categories/, /tags/        -> dist/categories/index.html ...
//   pagination   /, /page2/ .. /page7/       -> dist/index.html ...
//   other_pages  /404.html, /googlee90…html, -> copied verbatim
//                /images/**/**.html
//   redirects    /aic/                       -> Astro static-output meta-refresh
//                page (dist/aic/index.html) keeping the former no-category
//                URL of 2019-01-09-aic.md reachable after the `scategory`
//                typo fix moved the post to /statistics/aic/.
//
// Non-HTML routes (feeds_misc: ads.txt, banner.js, ...) are out of scope for
// stage 2 and are intentionally skipped.

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const inventoryPath = path.join(repoRoot, 'docs', 'migration-url-inventory.json');
const distDir = path.join(repoRoot, 'dist');

/** HTML route groups from the inventory, in inventory key order. */
const HTML_GROUPS = ['posts', 'notes', 'archives', 'pagination', 'other_pages', 'redirects'];

function expectedDistFile(route) {
  const cleaned = route.replace(/^\/+/, '');
  // Trailing-slash routes are directory format: <path>/index.html.
  return route.endsWith('/') ? path.join(distDir, cleaned, 'index.html') : path.join(distDir, cleaned);
}

const inventory = JSON.parse(readFileSync(inventoryPath, 'utf8'));
const routes = inventory.routes?.pages ?? {};

if (!existsSync(distDir)) {
  console.error(`URL parity FAILED: dist/ not found at ${distDir}. Run \`npm run build\` first.`);
  process.exit(1);
}

const missing = [];
let checked = 0;
for (const group of HTML_GROUPS) {
  for (const route of routes[group] ?? []) {
    checked += 1;
    if (!existsSync(expectedDistFile(route))) missing.push(route);
  }
}

const expectedTotal = inventory.counts?.routes_html ?? checked;
if (checked !== expectedTotal) {
  console.error(
    `URL parity FAILED: checked ${checked} routes but the inventory declares ${expectedTotal} HTML routes. ` +
      'The inventory or this script needs updating.'
  );
  process.exit(1);
}

if (missing.length > 0) {
  console.error(`URL parity FAILED: ${missing.length}/${checked} HTML routes missing from dist/:`);
  for (const route of missing) console.error(`  - ${route}`);
  process.exit(1);
}

console.log(`URL parity OK: all ${checked}/${checked} HTML routes from docs/migration-url-inventory.json exist in dist/`);
