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

const DATE_PREFIX = /^\d{4}-\d{2}-\d{2}-/;

/** Jekyll `:title` — filename without the date prefix and extension. */
export function postSlug(post: PostEntry): string {
  return post.id.replace(DATE_PREFIX, '');
}

/** Normalises Jekyll's string-or-list front-matter values to a clean list. */
function toList(value: string | string[] | undefined): string[] {
  if (!value) return [];
  const items = Array.isArray(value) ? value : [value];
  return items.map((item) => item.trim()).filter((item) => item.length > 0);
}

/** Normalises schema-accepted date values to a `Date`. */
export function toDate(value: Date | string | undefined): Date {
  if (value instanceof Date) return value;
  const parsed = value ? new Date(value) : new Date(0);
  return Number.isNaN(parsed.getTime()) ? new Date(0) : parsed;
}

/** `YYYY-MM-DD` (site timezone-agnostic, for display and `datetime` attrs). */
export function formatDate(value: Date | string | undefined): string {
  return toDate(value).toISOString().slice(0, 10);
}

/**
 * Jekyll post categories: the `category` field (string or list) merged with
 * `categories`. The typo'd `scategory` field is intentionally ignored —
 * Jekyll ignores it too, so it must not leak into URLs.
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

/** Jekyll order: newest first; deterministic tie-break on the entry id. */
export function sortEntriesByDateDesc<
  T extends { id: string; data: { date?: Date | string } },
>(entries: T[]): T[] {
  return [...entries].sort((a, b) => {
    const byDate = toDate(b.data.date).getTime() - toDate(a.data.date).getTime();
    return byDate !== 0 ? byDate : a.id.localeCompare(b.id);
  });
}
