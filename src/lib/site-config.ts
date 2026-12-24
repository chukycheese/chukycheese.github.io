// Site-wide settings carried over from the former Jekyll `_config.yml`
// (issue #13, stage 5/5 cutover).
//
// Analytics identifiers and script URLs can be overridden at build time with
// environment variables (GitHub Actions / local shell). Setting a variable to
// an empty string disables that script.

type EnvName = string;

function readEnv(names: EnvName[]): string | undefined {
  for (const name of names) {
    if (typeof process !== 'undefined' && process.env && process.env[name] !== undefined) {
      return process.env[name];
    }
    const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    if (metaEnv && metaEnv[name] !== undefined) {
      return metaEnv[name];
    }
  }
  return undefined;
}

/** True for `astro build` (production output); false in `astro dev`. */
export const IS_PRODUCTION_BUILD = Boolean(
  (import.meta as unknown as { env?: Record<string, unknown> }).env?.PROD
);

export const SITE = {
  title: 'Make a dent in the universe',
  description: 'A few things about data science',
  author: 'Kyoyoung Chu',
  authorEmail: 'chu.kyoyoung@gmail.com',
  locale: 'en-US',
  ogImage: '/images/chukycheese profile.jpeg',
  /** Origin of the public site; mirrors `site` in astro.config.mjs. */
  url: 'https://chukycheese.github.io',
} as const;

/**
 * giscus settings from the former `_config.yml` `comments.giscus` block.
 * `mapping: pathname` must stay unchanged: existing comment threads are
 * keyed on the post pathname, which the Astro routes reproduce 1:1.
 */
export const GISCUS = {
  repo: 'chukycheese/chukycheese.github.io',
  repoId: 'MDEwOlJlcG9zaXRvcnkxNjM4MTA2NDE=',
  category: 'Announcements',
  categoryId: 'DIC_kwDOCcONUc4DNXCX',
  mapping: 'pathname',
  strict: '0',
  reactionsEnabled: '1',
  emitMetadata: '0',
  inputPosition: 'bottom',
  lang: 'ko',
} as const;

/** Google Analytics 4 (gtag) — production builds only. */
export const GTAG_MEASUREMENT_ID =
  readEnv(['GTAG_MEASUREMENT_ID', 'PUBLIC_GTAG_MEASUREMENT_ID']) ?? 'G-YJ6YT5ZC2F';

/** Umami (self-hosted) — production builds only. */
export const UMAMI_SCRIPT_URL =
  readEnv(['UMAMI_SCRIPT_URL', 'PUBLIC_UMAMI_SCRIPT_URL']) ?? 'https://umami-gray-mu.vercel.app/script.js';

export const UMAMI_WEBSITE_ID =
  readEnv(['UMAMI_WEBSITE_ID', 'PUBLIC_UMAMI_WEBSITE_ID']) ?? '3ac99544-3b89-4807-9fea-e3dd9a985632';

/** Google AdSense loader (kept from the Jekyll head; ads.txt authorizes the client). */
export const ADSENSE_CLIENT =
  readEnv(['ADSENSE_CLIENT', 'PUBLIC_ADSENSE_CLIENT']) ?? 'ca-pub-8655245101401155';
