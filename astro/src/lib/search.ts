// Pure client-side search & snippet helpers (issue #13, stage 4/5).
// Shared between `/search/` in the browser and Node unit tests.

import type { GardenStage } from './urls';

export interface SearchDocument {
  url: string;
  kind: 'post' | 'note';
  title: string;
  date: string;
  updated?: string;
  stage?: GardenStage;
  minutes?: number;
  categories: string[];
  tags: string[];
  excerpt: string;
  body: string;
}

export interface SearchHit {
  doc: SearchDocument;
  score: number;
  snippet: string;
}

export type KindFilter = 'all' | 'post' | 'note';

export function tokenizeQuery(query: string): string[] {
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

function countOccurrences(haystack: string, needle: string, cap = 5): number {
  if (!needle) return 0;
  let count = 0;
  let pos = 0;
  while (count < cap) {
    const idx = haystack.indexOf(needle, pos);
    if (idx === -1) break;
    count += 1;
    pos = idx + needle.length;
  }
  return count;
}

export function buildMatchSnippet(doc: SearchDocument, tokens: string[], maxChars = 170): string {
  const source = doc.body || doc.excerpt;
  if (!source) return doc.excerpt;
  const lower = source.toLowerCase();

  let firstMatch = -1;
  for (const token of tokens) {
    const idx = lower.indexOf(token);
    if (idx !== -1 && (firstMatch === -1 || idx < firstMatch)) {
      firstMatch = idx;
    }
  }

  if (firstMatch === -1) {
    return doc.excerpt || (source.length > maxChars ? `${source.slice(0, maxChars - 1)}…` : source);
  }

  const start = Math.max(0, firstMatch - 48);
  const end = Math.min(source.length, start + maxChars);
  let slice = source.slice(start, end).trim();
  if (start > 0) slice = `…${slice}`;
  if (end < source.length) slice = `${slice}…`;
  return slice;
}

/**
 * Performs case-insensitive Korean + English substring/token search across
 * title, tags/categories, excerpt, and body text. All tokens must match
 * somewhere in the document (AND semantics).
 */
export function searchDocuments(
  docs: SearchDocument[],
  query: string,
  kindFilter: KindFilter = 'all'
): SearchHit[] {
  const tokens = tokenizeQuery(query);
  const filteredByKind =
    kindFilter === 'all' ? docs : docs.filter((doc) => doc.kind === kindFilter);

  if (tokens.length === 0) return [];

  const normalizedQuery = query.trim().toLowerCase();
  const hits: SearchHit[] = [];

  for (const doc of filteredByKind) {
    const titleLower = doc.title.toLowerCase();
    const taxonomyLower = [...doc.categories, ...doc.tags].join(' ').toLowerCase();
    const excerptLower = doc.excerpt.toLowerCase();
    const bodyLower = doc.body.toLowerCase();

    let score = 0;
    let allMatched = true;

    for (const token of tokens) {
      let tokenScore = 0;
      if (titleLower.includes(token)) tokenScore += 12;
      if (taxonomyLower.includes(token)) tokenScore += 7;
      if (excerptLower.includes(token)) tokenScore += 4;
      const bodyCount = countOccurrences(bodyLower, token, 5);
      if (bodyCount > 0) tokenScore += 1 + bodyCount * 0.5;

      if (tokenScore === 0) {
        allMatched = false;
        break;
      }
      score += tokenScore;
    }

    if (!allMatched) continue;

    if (titleLower === normalizedQuery) score += 30;
    else if (titleLower.includes(normalizedQuery)) score += 10;

    hits.push({
      doc,
      score,
      snippet: buildMatchSnippet(doc, tokens),
    });
  }

  hits.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.doc.date.localeCompare(a.doc.date);
  });

  return hits;
}
