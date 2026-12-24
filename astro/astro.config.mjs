// @ts-check
import { defineConfig } from 'astro/config';
import { copyFileSync, cpSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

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
globalThis.decodeURI = function tolerantDecodeURI(uri) {
  try {
    return originalDecodeURI(uri);
  } catch {
    return String(uri);
  }
};

/**
 * Stage 2 (issue #13): copy repo-root static assets the Jekyll site serves
 * into `dist/` so post markdown (`/images/...` paths) and the inventory's
 * `other_pages` HTML routes resolve 1:1. The Jekyll sources stay untouched —
 * files are copied, never moved or modified.
 *
 * `import.meta.url` is this config file (`astro/astro.config.mjs`), so the
 * repo root is one directory up.
 */
function copyRepoStatic() {
  return {
    name: 'copy-repo-static',
    hooks: {
      'astro:build:done': ({ dir, logger }) => {
        const distDir = fileURLToPath(dir);
        const repoRoot = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');

        const imagesSrc = path.join(repoRoot, 'images');
        if (existsSync(imagesSrc)) {
          cpSync(imagesSrc, path.join(distDir, 'images'), { recursive: true });
          logger.info('Copied repo images/ into dist/images/');
        }

        const googleVerification = 'googlee90b5295da6ab1d2.html';
        const verifySrc = path.join(repoRoot, googleVerification);
        if (existsSync(verifySrc)) {
          copyFileSync(verifySrc, path.join(distDir, googleVerification));
          logger.info(`Copied ${googleVerification} into dist/`);
        }
      },
    },
  };
}

// https://astro.build/config
// Stage 2: content collections + 1:1 Jekyll permalink routes. Static output
// aimed at the GitHub Pages domain. The live Jekyll site on `master` remains
// authoritative until the migration (issue #13) completes.
export default defineConfig({
  site: 'https://chukycheese.github.io',
  output: 'static',
  trailingSlash: 'ignore',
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
