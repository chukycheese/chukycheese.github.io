// @ts-check
import { defineConfig } from 'astro/config';
import { copyFileSync, cpSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { remarkWikilinks } from './src/lib/remark-wikilinks';

// Stage 5 cutover: the Astro project lives at the repository root, so the
// repo root is the directory containing this config.
const REPO_ROOT = fileURLToPath(new URL('.', import.meta.url));

/**
 * Legacy-URL tolerance (issue #13, stage 2/5).
 *
 * Astro's markdown pipeline (`remark-collect-images`) runs `decodeURI()` on
 * every image URL. One untouched Jekyll post
 * (`2019-01-03-ch9_regression_analysis.md`) embeds a 2016-era Naver image
 * URL with EUC-KR percent-encoding (`.../%C1%A6%B8%F1_....png`), which is
 * not valid UTF-8, so `decodeURI` throws "URI malformed" and the build
 * fails. Jekyll serves that URL verbatim and browsers request it verbatim,
 * so the correct migration behavior is to leave such URLs untouched: keep
 * the original string whenever decoding fails.
 *
 * Scoped to the build process (`astro build`/`astro check`); nothing in the
 * pipeline relies on decodeURI throwing.
 */
const originalDecodeURI = globalThis.decodeURI;
/** @param {string} uri */
globalThis.decodeURI = function tolerantDecodeURI(uri) {
  try {
    return originalDecodeURI(uri);
  } catch {
    return String(uri);
  }
};

/**
 * Copy repo-root static assets into `dist/` so post markdown (`/images/...`
 * paths), verification files, and the inventory's `other_pages` HTML routes
 * resolve 1:1 with the former Jekyll output.
 */
function copyRepoStatic() {
  return {
    name: 'copy-repo-static',
    hooks: {
      'astro:build:done': ({ dir, logger }) => {
        const distDir = fileURLToPath(dir);
        const repoRoot = REPO_ROOT;

        const imagesSrc = path.join(repoRoot, 'images');
        if (existsSync(imagesSrc)) {
          cpSync(imagesSrc, path.join(distDir, 'images'), { recursive: true });
          logger.info('Copied repo images/ into dist/images/');
        }

        // Favicons referenced by the Astro <head> (stage 3): repo-root
        // favicon.ico plus the three assets/images/ icons. Copied, never
        // moved — the Jekyll sources stay untouched.
        const rootFavicons = ['favicon.ico'];
        for (const file of rootFavicons) {
          const src = path.join(repoRoot, file);
          if (existsSync(src)) copyFileSync(src, path.join(distDir, file));
        }
        const assetFavicons = ['favicon.svg', 'favicon-32x32.png', 'apple-touch-icon.png'];
        for (const file of assetFavicons) {
          const src = path.join(repoRoot, 'assets', 'images', file);
          if (existsSync(src)) {
            mkdirSync(path.join(distDir, 'assets', 'images'), { recursive: true });
            copyFileSync(src, path.join(distDir, 'assets', 'images', file));
          }
        }
        if (existsSync(path.join(distDir, 'favicon.ico'))) {
          logger.info('Copied favicons into dist/ (favicon.ico, assets/images/)');
        }

        const googleVerification = 'googlee90b5295da6ab1d2.html';
        const verifySrc = path.join(repoRoot, googleVerification);
        if (existsSync(verifySrc)) {
          copyFileSync(verifySrc, path.join(distDir, googleVerification));
          logger.info(`Copied ${googleVerification} into dist/`);
        }

        // ads.txt (Google AdSense authorized sellers) — served as-is.
        const adsSrc = path.join(repoRoot, 'ads.txt');
        if (existsSync(adsSrc)) {
          copyFileSync(adsSrc, path.join(distDir, 'ads.txt'));
          logger.info('Copied ads.txt into dist/');
        }
      },
    },
  };
}

// https://astro.build/config
// Static output for GitHub Pages with the custom domain blog.chukycheese.dev
// (pinned via public/CNAME -> dist/CNAME).
export default defineConfig({
  site: 'https://blog.chukycheese.dev',
  output: 'static',
  trailingSlash: 'ignore',
  /**
   * Legacy-URL safety net: `2019-01-09-aic.md` had a `scategory` front-matter
   * typo that Jekyll (and this Astro port) ignored, so the post lived at
   * `/aic/` with no category segment. Fixing the typo moves it to
   * `/statistics/aic/` (Jekyll permalink `/:categories/:title/`); the
   * redirect keeps the former URL reachable. In `output: 'static'` Astro
   * emits a meta-refresh HTML page at `dist/aic/index.html`, so GitHub Pages
   * serves it with no server config.
   */
  redirects: {
    '/aic/': '/statistics/aic/',
  },
  markdown: {
    // remarkMath parses `$...$` / `$$...$$` (remark-math) into math nodes;
    // remarkWikilinks already skips `math`/`inlineMath` nodes, so the two
    // plugins are order-safe. rehypeKatex then renders the math nodes with
    // self-hosted KaTeX (CSS imported in BaseLayout.astro — no CDN).
    remarkPlugins: [remarkMath, [remarkWikilinks, { repoRoot: REPO_ROOT }]],
    rehypePlugins: [rehypeKatex],
  },
  image: {
    // Stage 2 does no asset processing: content images are remote URLs or
    // absolute `/images/...` paths served verbatim from the copied repo
    // assets, and the Jekyll HTML must be reproduced 1:1. The noop service
    // keeps the default sharp binary out of the build (stage 3 can switch
    // to sharp when it starts processing local images).
    service: { entrypoint: 'astro/assets/services/noop' },
  },
  integrations: [copyRepoStatic()],
});
