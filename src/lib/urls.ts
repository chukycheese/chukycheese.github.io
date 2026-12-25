// Jekyll permalink parity helpers (issue #13, stage 2/5).
//
// `_config.yml` uses:
//   permalink: /:categories/:title/     (posts)
//   permalink: /notes/:path/            (notes collection)
// `:title` is the post slug (filename minus the `YYYY-MM-DD-` prefix) and
// `:categories` collapses away entirely when a post has no categories
// (e.g. 2019-01-09-aic.md -> /aic/).

import type { CollectionEntry } from 'astro:content';

export type PostEntry = CollectionEntry<'posts'>;
export type NoteEntry = CollectionEntry<'notes'>;
export type GardenStage = 'seedling' | 'budding' | 'evergreen';

const DATE_PREFIX = /^\d{4}-\d{2}-\d{2}-/;
const SITE_ORIGIN_RE = /^https?:\/\/(?:blog\.chukycheese\.dev|chukycheese\.github\.io)/i;

/** Jekyll `:title` — filename without the date prefix and extension. */
export function postSlug(post: PostEntry): string {
  return post.id.replace(DATE_PREFIX, '');
}

/** Strips an optional `YYYY-MM-DD-` prefix from an entry id. */
export function stripDatePrefix(id: string): string {
  return id.replace(DATE_PREFIX, '');
}

/** Normalises Jekyll's string-or-list front-matter values to a clean list. */
export function toList(value: string | string[] | undefined): string[] {
  if (!value) return [];
  const items = Array.isArray(value) ? value : [value];
  return items.map((item) => item.trim()).filter((item) => item.length > 0);
}

/** Merged, deduplicated tag list across `tag` and `tags` front-matter fields. */
export function entryTags(entry: {
  data: { tag?: string | string[]; tags?: string | string[] };
}): string[] {
  return [...new Set([...toList(entry.data.tag), ...toList(entry.data.tags)])];
}

/** Normalises schema-accepted date values to a `Date`. */
export function toDate(value: Date | string | undefined): Date {
  if (value instanceof Date) return value;
  const parsed = value ? new Date(value) : new Date(0);
  return Number.isNaN(parsed.getTime()) ? new Date(0) : parsed;
}

/** Returns a valid `Date` only when `updated` is explicitly set. */
export function entryUpdated(entry: { data: { updated?: Date | string } }): Date | undefined {
  const raw = entry.data.updated;
  if (!raw) return undefined;
  const parsed = raw instanceof Date ? raw : new Date(raw);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

/** `YYYY-MM-DD` (site timezone-agnostic, for display and `datetime` attrs). */
export function formatDate(value: Date | string | undefined): string {
  return toDate(value).toISOString().slice(0, 10);
}

/** `YYYY-MM-DD` for `updated` when present, otherwise `undefined`. */
export function formatUpdatedDate(entry: {
  data: { updated?: Date | string };
}): string | undefined {
  const updated = entryUpdated(entry);
  return updated ? updated.toISOString().slice(0, 10) : undefined;
}

/**
 * Jekyll post categories: the `category` field (string or list) merged with
 * `categories`. (Historical note: 2019-01-09-aic.md used to carry the typo'd
 * `scategory` field, which Jekyll ignored, leaving that post at `/aic/`.
 * The typo is fixed and `/aic/` is now an Astro redirect to
 * `/statistics/aic/` — see astro.config.mjs.)
 */
export function postCategories(post: PostEntry): string[] {
  return [...new Set([...toList(post.data.category), ...toList(post.data.categories)])];
}

/**
 * URL exactly as Jekyll built it: `/{categories.join('/')}/{slug}/`, with
 * the category part dropped when empty. Always ends with `/` so giscus's
 * `pathname` comment mapping keeps working unchanged.
 */
export function postUrl(post: PostEntry): string {
  const categories = postCategories(post);
  const slug = postSlug(post);
  return categories.length > 0 ? `/${categories.join('/')}/${slug}/` : `/${slug}/`;
}

/** Jekyll notes collection URL: `/notes/:path/`. */
export function noteUrl(note: NoteEntry): string {
  return `/notes/${note.id}/`;
}

/** Astro route param for a URL like `/statistics/anova/` -> `statistics/anova`. */
export function urlToParam(url: string): string {
  return url.replace(/^\/+/, '').replace(/\/+$/, '');
}

/**
 * Normalises a raw markdown/HTML href into an internal canonical path
 * (leading and trailing `/`), or returns `null` for external/asset/fragment URLs.
 */
export function normalizeInternalHref(href: string): string | null {
  const trimmed = href.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  if (/^(mailto|tel|javascript|data):/i.test(trimmed)) return null;

  let pathname = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    if (!SITE_ORIGIN_RE.test(trimmed)) return null;
    pathname = trimmed.replace(SITE_ORIGIN_RE, '') || '/';
  } else if (!trimmed.startsWith('/')) {
    return null;
  }

  pathname = pathname.split('#')[0].split('?')[0];
  if (!pathname.startsWith('/')) pathname = `/${pathname}`;
  if (pathname.startsWith('/images/') || pathname.startsWith('/assets/')) return null;
  if (/\.(png|jpe?g|gif|svg|webp|ico|pdf|css|js|xml|json)$/i.test(pathname)) return null;

  if (pathname !== '/' && !pathname.endsWith('/') && !pathname.endsWith('.html')) {
    pathname = `${pathname}/`;
  }
  return pathname;
}

/** Jekyll order: newest first; deterministic tie-break on the entry id. */
export function sortEntriesByDateDesc<
  T extends { id: string; data: { date?: Date | string } },
>(entries: T[]): T[] {
  return [...entries].sort((a, b) => {
    const byDate = toDate(b.data.date).getTime() - toDate(a.data.date).getTime();
    return byDate !== 0 ? byDate : a.id.localeCompare(b.id);
  });
}

/** Digital Garden order: most recently updated (falling back to `date`) first. */
export function sortEntriesByUpdatedDesc<
  T extends { id: string; data: { date?: Date | string; updated?: Date | string } },
>(entries: T[]): T[] {
  return [...entries].sort((a, b) => {
    const aTime = (entryUpdated(a) ?? toDate(a.data.date)).getTime();
    const bTime = (entryUpdated(b) ?? toDate(b.data.date)).getTime();
    if (bTime !== aTime) return bTime - aTime;
    const byDate = toDate(b.data.date).getTime() - toDate(a.data.date).getTime();
    return byDate !== 0 ? byDate : a.id.localeCompare(b.id);
  });
}
