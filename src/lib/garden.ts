// Digital Garden graph utilities (issue #13, stage 4/5):
// - Builds a shared post + note catalog from `_posts/` and `_notes/`
// - Resolves [[slug]], [[title]], [[slug|label]], and [[slug#heading|label]] wikilinks
// - Computes build-time Backlinks (wikilinks + internal links) and Related entries

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { parseTolerantFrontmatter, splitFrontmatter } from './tolerant-frontmatter';
import { slugify, stripMarkdown } from './text';
import {
  formatDate,
  normalizeInternalHref,
  stripDatePrefix,
  toList,
  type GardenStage,
} from './urls';

export interface GardenEntryMeta {
  kind: 'post' | 'note';
  id: string;
  slug: string;
  url: string;
  title: string;
  date: string;
  updated?: string;
  stage?: GardenStage;
  categories: string[];
  tags: string[];
}

export interface GardenCatalog {
  items: GardenEntryMeta[];
  byUrl: Map<string, GardenEntryMeta>;
  byId: Map<string, GardenEntryMeta>;
  bySlug: Map<string, GardenEntryMeta>;
  byTitle: Map<string, GardenEntryMeta>;
  byTitleSlug: Map<string, GardenEntryMeta>;
}

export interface ResolvedWikilink {
  entry: GardenEntryMeta | null;
  url: string | null;
  label: string;
  target: string;
}

export interface BacklinkItem {
  source: GardenEntryMeta;
  snippet: string;
}

export interface RelatedItem {
  entry: GardenEntryMeta;
  score: number;
  sharedTopics: string[];
}

const VALID_STAGES = new Set<GardenStage>(['seedling', 'budding', 'evergreen']);

function parseStage(raw: unknown): GardenStage | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().toLowerCase() as GardenStage;
  return VALID_STAGES.has(trimmed) ? trimmed : undefined;
}

function parseOptionalDate(raw: unknown): string | undefined {
  if (!raw) return undefined;
  const parsed = raw instanceof Date ? raw : new Date(String(raw));
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString().slice(0, 10);
}

export function createGardenCatalog(items: GardenEntryMeta[]): GardenCatalog {
  const byUrl = new Map<string, GardenEntryMeta>();
  const byId = new Map<string, GardenEntryMeta>();
  const bySlug = new Map<string, GardenEntryMeta>();
  const byTitle = new Map<string, GardenEntryMeta>();
  const byTitleSlug = new Map<string, GardenEntryMeta>();

  for (const item of items) {
    byUrl.set(item.url.toLowerCase(), item);
    byId.set(item.id.toLowerCase(), item);
    if (!bySlug.has(item.slug.toLowerCase())) {
      bySlug.set(item.slug.toLowerCase(), item);
    }
    const normalizedTitle = item.title.trim().replace(/\s+/g, ' ').toLowerCase();
    if (normalizedTitle && !byTitle.has(normalizedTitle)) {
      byTitle.set(normalizedTitle, item);
    }
    const titleSlug = slugify(item.title);
    if (titleSlug && !byTitleSlug.has(titleSlug)) {
      byTitleSlug.set(titleSlug, item);
    }
  }

  return { items, byUrl, byId, bySlug, byTitle, byTitleSlug };
}

function readCollectionMetas(dir: string, kind: 'post' | 'note'): GardenEntryMeta[] {
  let files: string[];
  try {
    files = readdirSync(dir)
      .filter((file) => file.toLowerCase().endsWith('.md'))
      .sort();
  } catch {
    return [];
  }

  const results: GardenEntryMeta[] = [];
  for (const file of files) {
    const raw = readFileSync(path.join(dir, file), 'utf8');
    const fm = parseTolerantFrontmatter(raw);
    if (!fm || typeof fm.title !== 'string') continue;

    const id = file.slice(0, -3);
    const slug = stripDatePrefix(id);
    const categories =
      kind === 'post'
        ? [
            ...new Set([
              ...toList(fm.category as string | string[] | undefined),
              ...toList(fm.categories as string | string[] | undefined),
            ]),
          ]
        : [];
    const tags = [
      ...new Set([
        ...toList(fm.tag as string | string[] | undefined),
        ...toList(fm.tags as string | string[] | undefined),
      ]),
    ];
    const url =
      kind === 'post'
        ? categories.length > 0
          ? `/${categories.join('/')}/${slug}/`
          : `/${slug}/`
        : `/notes/${id}/`;

    results.push({
      kind,
      id,
      slug,
      url,
      title: fm.title,
      date: formatDate(fm.date as Date | string | undefined),
      updated: parseOptionalDate(fm.updated),
      stage: parseStage(fm.stage),
      categories,
      tags,
    });
  }
  return results;
}

interface CatalogCacheEntry {
  signature: string;
  catalog: GardenCatalog;
}

const catalogCache = new Map<string, CatalogCacheEntry>();

function collectionSignature(dir: string): string {
  try {
    const files = readdirSync(dir)
      .filter((f) => f.toLowerCase().endsWith('.md'))
      .sort();
    return files
      .map((f) => {
        const st = statSync(path.join(dir, f));
        return `${f}:${st.mtimeMs}:${st.size}`;
      })
      .join('|');
  } catch {
    return '';
  }
}

/**
 * Loads the full post + note catalog straight from `_posts/` and `_notes/`.
 * Used by the markdown remark plugin during `renderMarkdown()` before Astro's
 * `getCollection()` finishes, and cached by file mtime/size signature.
 */
export function loadGardenCatalogFromDisk(repoRoot: string): GardenCatalog {
  const postsDir = path.join(repoRoot, '_posts');
  const notesDir = path.join(repoRoot, '_notes');
  const signature = `${collectionSignature(postsDir)}::${collectionSignature(notesDir)}`;
  const cached = catalogCache.get(repoRoot);
  if (cached && cached.signature === signature) return cached.catalog;

  const items = [
    ...readCollectionMetas(postsDir, 'post'),
    ...readCollectionMetas(notesDir, 'note'),
  ];
  const catalog = createGardenCatalog(items);
  catalogCache.set(repoRoot, { signature, catalog });
  return catalog;
}

/**
 * Resolves `slug`, `title`, `slug|label`, or `slug#heading|label` inside `[[...]]`.
 */
export function resolveWikilink(inner: string, catalog: GardenCatalog): ResolvedWikilink {
  const pipeIndex = inner.indexOf('|');
  const rawTarget = (pipeIndex >= 0 ? inner.slice(0, pipeIndex) : inner).trim();
  const explicitLabel = pipeIndex >= 0 ? inner.slice(pipeIndex + 1).trim() : '';

  const hashIndex = rawTarget.indexOf('#');
  const targetPart = (hashIndex >= 0 ? rawTarget.slice(0, hashIndex) : rawTarget).trim();
  const headingPart = hashIndex >= 0 ? rawTarget.slice(hashIndex + 1).trim() : '';
  const headingHash = headingPart ? `#${slugify(headingPart)}` : '';

  const normalizedKey = targetPart.replace(/^\/+|\/+$/g, '').toLowerCase();
  const urlCandidate = `/${normalizedKey}/`;
  const titleNormalized = targetPart.replace(/\s+/g, ' ').toLowerCase();
  const slugifiedTarget = slugify(targetPart);

  const entry =
    catalog.byUrl.get(urlCandidate) ??
    catalog.byId.get(normalizedKey) ??
    (normalizedKey.startsWith('notes/')
      ? catalog.byId.get(normalizedKey.slice('notes/'.length))
      : undefined) ??
    catalog.bySlug.get(normalizedKey) ??
    catalog.byTitle.get(titleNormalized) ??
    (slugifiedTarget ? catalog.bySlug.get(slugifiedTarget) : undefined) ??
    (slugifiedTarget ? catalog.byTitleSlug.get(slugifiedTarget) : undefined) ??
    null;

  const label = explicitLabel || (entry ? entry.title : targetPart);
  const url = entry ? `${entry.url}${headingHash}` : null;

  return { entry, url, label, target: targetPart };
}

/**
 * Masks code, math, and Liquid spans with spaces so link/wikilink scanning
 * never treats code examples or formulas as references.
 */
function maskNonProse(body: string): string {
  const blank = (match: string) => match.replace(/[^\n]/g, ' ');
  return body
    .replace(/```[\s\S]*?```/g, blank)
    .replace(/~~~[\s\S]*?~~~/g, blank)
    .replace(/\{%\s*raw\s*%\}[\s\S]*?\{%\s*endraw\s*%\}/g, blank)
    .replace(/\{%[\s\S]*?%\}/g, blank)
    .replace(/\{\{[\s\S]*?\}\}/g, blank)
    .replace(/\$\$[\s\S]*?\$\$/g, blank)
    .replace(/`[^`\n]+`/g, blank)
    .replace(/\$(?!\s)[^$\n]+?(?<!\s)\$/g, blank);
}

function extractContextSnippet(body: string, index: number): string {
  const lineStart = body.lastIndexOf('\n', index) + 1;
  const lineEndRaw = body.indexOf('\n', index);
  const lineEnd = lineEndRaw === -1 ? body.length : lineEndRaw;
  const rawLine = body.slice(lineStart, lineEnd).replace(/^\s*[-*+]\s+/, '');
  const plain = stripMarkdown(rawLine);
  if (plain.length <= 160) return plain;
  return `${plain.slice(0, 157).trimEnd()}…`;
}

export interface OutboundReference {
  targetUrl: string;
  snippet: string;
}

/** Extracts resolved wikilinks and internal links from a markdown body. */
export function extractOutboundReferences(
  body: string,
  catalog: GardenCatalog,
  sourceUrl: string
): OutboundReference[] {
  const masked = maskNonProse(body);
  const seen = new Map<string, OutboundReference>();

  const record = (url: string | null, index: number) => {
    if (!url) return;
    const baseTarget = url.split('#')[0];
    if (baseTarget === sourceUrl) return;
    const resolved = catalog.byUrl.get(baseTarget.toLowerCase());
    if (!resolved || resolved.url === sourceUrl) return;
    if (!seen.has(resolved.url)) {
      seen.set(resolved.url, {
        targetUrl: resolved.url,
        snippet: extractContextSnippet(body, index),
      });
    }
  };

  // 1. Wikilinks [[...]] (not preceded by ! or \)
  const wikilinkRe = /(?<![!\\])\[\[([^[\]\n]+?)\]\]/g;
  for (const match of masked.matchAll(wikilinkRe)) {
    const resolved = resolveWikilink(match[1], catalog);
    if (resolved.entry) record(resolved.entry.url, match.index ?? 0);
  }

  // 2. Standard markdown links [text](url) or [text](<url>)
  const mdLinkRe = /(?<!!)\[[^\]]*\]\((?:<([^>\s]+)>|([^\s)]+))(?:\s+"[^"]*")?\)/g;
  for (const match of masked.matchAll(mdLinkRe)) {
    const rawHref = match[1] ?? match[2] ?? '';
    const norm = normalizeInternalHref(rawHref);
    if (norm) record(norm, match.index ?? 0);
  }

  // 3. Autolinks <https://blog.chukycheese.dev/...> or legacy <https://chukycheese.github.io/...>
  const autoLinkRe = /<(https?:\/\/(?:blog\.chukycheese\.dev|chukycheese\.github\.io)[^>\s]+)>/gi;
  for (const match of masked.matchAll(autoLinkRe)) {
    const norm = normalizeInternalHref(match[1]);
    if (norm) record(norm, match.index ?? 0);
  }

  // 4. HTML <a href="...">
  const htmlLinkRe = /<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>/gi;
  for (const match of masked.matchAll(htmlLinkRe)) {
    const norm = normalizeInternalHref(match[1]);
    if (norm) record(norm, match.index ?? 0);
  }

  return [...seen.values()];
}

export interface GardenConnections {
  backlinksByUrl: Map<string, BacklinkItem[]>;
  relatedByUrl: Map<string, RelatedItem[]>;
}

/**
 * Computes build-time backlinks and related entries across all posts and notes.
 */
export function buildGardenConnections(
  entries: Array<{ meta: GardenEntryMeta; body: string }>,
  maxRelated = 4
): GardenConnections {
  const catalog = createGardenCatalog(entries.map((entry) => entry.meta));
  const backlinksByUrl = new Map<string, BacklinkItem[]>();
  const relatedByUrl = new Map<string, RelatedItem[]>();

  for (const { meta } of entries) {
    backlinksByUrl.set(meta.url, []);
  }

  for (const { meta: source, body } of entries) {
    const refs = extractOutboundReferences(body, catalog, source.url);
    for (const ref of refs) {
      const list = backlinksByUrl.get(ref.targetUrl);
      if (list) list.push({ source, snippet: ref.snippet });
    }
  }

  // Sort backlinks newest-first
  for (const [url, list] of backlinksByUrl) {
    list.sort((a, b) => {
      const byDate = b.source.date.localeCompare(a.source.date);
      return byDate !== 0 ? byDate : a.source.id.localeCompare(b.source.id);
    });
    backlinksByUrl.set(url, list);
  }

  // Compute related entries by shared tags (+3) and shared categories (+2),
  // excluding entries already shown in backlinks.
  for (const { meta: current } of entries) {
    const backlinkUrls = new Set(
      (backlinksByUrl.get(current.url) ?? []).map((b) => b.source.url)
    );
    const currentTags = new Set(current.tags.map((t) => t.toLowerCase()));
    const currentCategories = new Set(current.categories.map((c) => c.toLowerCase()));

    const candidates: RelatedItem[] = [];
    for (const { meta: other } of entries) {
      if (other.url === current.url || backlinkUrls.has(other.url)) continue;

      let score = 0;
      const sharedTopics: string[] = [];

      for (const tag of other.tags) {
        if (currentTags.has(tag.toLowerCase())) {
          score += 3;
          sharedTopics.push(tag);
        }
      }
      for (const cat of other.categories) {
        if (currentCategories.has(cat.toLowerCase())) {
          score += 2;
          if (!sharedTopics.some((t) => t.toLowerCase() === cat.toLowerCase())) {
            sharedTopics.push(cat);
          }
        }
      }

      if (score > 0) {
        candidates.push({ entry: other, score, sharedTopics });
      }
    }

    candidates.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const byDate = b.entry.date.localeCompare(a.entry.date);
      return byDate !== 0 ? byDate : a.entry.id.localeCompare(b.entry.id);
    });

    relatedByUrl.set(current.url, candidates.slice(0, maxRelated));
  }

  return { backlinksByUrl, relatedByUrl };
}

/** Helper to split body from raw markdown file when testing/scanning outside Astro. */
export function bodyFromRawMarkdown(contents: string): string {
  return splitFrontmatter(contents).body.replace(/^\r?\n/, '');
}
