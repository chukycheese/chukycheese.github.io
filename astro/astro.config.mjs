// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
// Stage 1 skeleton only: static output aimed at the GitHub Pages domain.
// The live Jekyll site on `master` remains authoritative until the
// migration (issue #13) completes.
export default defineConfig({
  site: 'https://chukycheese.github.io',
  output: 'static',
});
