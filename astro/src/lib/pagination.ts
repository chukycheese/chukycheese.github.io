// Mirrors Jekyll's `paginate: 7` / `paginate_path: /page:num/` settings:
// page 1 lives at `/`, later pages at `/page2/`, `/page3/`, ...

import type { PostEntry } from './urls';

export const POSTS_PER_PAGE = 7;

export function totalPages(postCount: number): number {
  return Math.max(1, Math.ceil(postCount / POSTS_PER_PAGE));
}

export function pageSlice(posts: PostEntry[], page: number): PostEntry[] {
  const start = (page - 1) * POSTS_PER_PAGE;
  return posts.slice(start, start + POSTS_PER_PAGE);
}

/** `/` for page 1, `/pageN/` for later pages (Jekyll paginate_path). */
export function pageUrl(page: number): string {
  return page <= 1 ? '/' : `/page${page}/`;
}
