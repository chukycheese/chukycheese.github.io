# Chuky's blog

[blog.chukycheese.dev](https://blog.chukycheese.dev) — a single-column Digital Garden
built with [Astro](https://astro.build) and deployed to GitHub Pages.

## Structure

```
_posts/                 blog posts (Markdown, Jekyll-style front matter)
_notes/                 short notes (Markdown)
images/                 post images, served at /images/...
assets/images/          favicons / apple-touch-icon
src/
  pages/                routes: home, /pageN/, posts, notes, /categories/, /tags/,
                        /search/, 404, /search-index.json, /feed.xml, /sitemap.xml, /robots.txt
  components/           header, footer, entry list, garden connections, giscus comments
  layouts/              BaseLayout (SEO head, theme init, analytics)
  lib/                  URL rules, content loader, Digital Garden graph, search, site config
  styles/global.css     oklch palette (Light default + Dark toggle)
scripts/
  check-url-parity.mjs  verifies dist/ against docs/migration-url-inventory.json
  check_links.mjs       internal link & image check over dist/
  check_meta_descriptions.py  front-matter description check for _posts/
tests/                  Astro unit tests (garden.test.ts) + Python validator tests
docs/migration-url-inventory.json  Stage 1 URL snapshot (60 HTML routes)
```

Root static files served as-is: `favicon.ico`, `ads.txt`, `googlee90b5295da6ab1d2.html`, and `public/CNAME` (`blog.chukycheese.dev` → `dist/CNAME`).

## Commands

```sh
npm ci
npm run dev          # local dev server
npm run check        # astro check (types/schema)
npm test             # Digital Garden + search unit tests
npm run build        # static build to dist/
npm run check:urls   # URL parity against docs/migration-url-inventory.json
npm run check:links  # internal links/images in dist/
npm run verify       # check + build + check:urls + check:links
```

Python checks (stdlib only):

```sh
python3 -m unittest discover -s tests -v   # validator unit tests
python3 scripts/check_meta_descriptions.py # unique, non-empty description per post
```

## Writing content

- Posts: `_posts/YYYY-MM-DD-slug.md` with `title`, `date`, `description` (required for SEO),
  optional `category`, `tag`/`tags`, `toc`, `mathjax`, `comment`, `stage`
  (`seedling` | `budding` | `evergreen`), `updated`.
- Notes: `_notes/YYYY-MM-DD-slug.md` with `title`, `date`, optional `tags`, `stage`, `updated`.
- Post URL: `/:categories/:title/`; note URL: `/notes/:path/` (unchanged from Jekyll).
- `[[slug]]` / `[[title|label]]` wikilinks resolve at build time to posts and notes;
  Backlinks and Related entries are generated automatically.

## Site config

`src/lib/site-config.ts` holds the site title, giscus settings, and analytics IDs.
`GTAG_MEASUREMENT_ID`, `UMAMI_SCRIPT_URL`, `UMAMI_WEBSITE_ID`, and `ADSENSE_CLIENT` can be
overridden through build-time environment variables (an empty value disables that script).
Analytics and AdSense load in production builds only (`astro build`).

giscus keeps `data-mapping="pathname"` so existing comment threads stay attached to the
unchanged post URLs.

## Deployment

GitHub Actions builds `dist/` and deploys it with GitHub Pages
(`.github/workflows/deploy.yml`); `Settings → Pages → Source` must be `GitHub Actions`.
