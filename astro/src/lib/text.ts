// Editorial text helpers for the stage 3 UI (issue #13, stage 3/5).
//
// Reading time and excerpts are derived from the untouched Jekyll markdown
// body at render time — nothing is written back to `_posts/`/`_notes/`.

/**
 * Jekyll-style reading time: whitespace-split word count over the raw
 * markdown body, divided by `words_per_minute: 150` from `_config.yml`.
 * (Jekyll's `number_of_words` also splits on whitespace, so this matches
 * the reading time the live site shows, including its Korean undercount.)
 */
export function readingMinutes(body: string, wordsPerMinute = 150): number {
  const words = body.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / wordsPerMinute));
}

/** Strips common markdown so a body block can serve as a plain excerpt. */
export function stripMarkdown(block: string): string {
  return block
    // fenced code blocks, indented code, images: no usable excerpt text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/~~~[\s\S]*?~~~/g, ' ')
    .replace(/^\s{4,}\S.*$/gm, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    // wikilinks collapse to explicit label or target
    .replace(/\[\[([^[\]\n|]+)\|([^[\]\n]+)\]\]/g, '$2')
    .replace(/\[\[([^[\]\n]+)\]\]/g, '$1')
    // links keep their text, reference links collapse to text/label
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\[[^\]]*\]/g, '$1')
    .replace(/^\s*\[[^\]]+\]:\s+\S+.*$/gm, ' ')
    // headings, emphasis, inline code markers, block quotes
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/`([^`]*)`/g, '$1')
    // html tags and html comments
    .replace(/<[^>]+>/g, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Plain-text extractor for the build-time search index: keeps code identifiers
 * inside fenced blocks while removing markdown/HTML/Liquid syntax noise.
 */
export function stripMarkdownForSearch(body: string): string {
  return body
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/\{%[\s\S]*?%\}/g, ' ')
    .replace(/\{\{[\s\S]*?\}\}/g, ' ')
    .replace(/```[^\n]*\n([\s\S]*?)```/g, ' $1 ')
    .replace(/~~~[^\n]*\n([\s\S]*?)~~~/g, ' $1 ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, ' $1 ')
    .replace(/\[\[([^[\]\n|]+)\|([^[\]\n]+)\]\]/g, ' $2 ')
    .replace(/\[\[([^[\]\n]+)\]\]/g, ' $1 ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, ' $1 ')
    .replace(/\[([^\]]*)\]\[[^\]]*\]/g, ' $1 ')
    .replace(/^\s*\[[^\]]+\]:\s+\S+.*$/gm, ' ')
    .replace(/^\s{0,3}#{1,6}\s+/gm, ' ')
    .replace(/^\s{0,3}>\s?/gm, ' ')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateAtWord(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const cut = text.slice(0, maxChars);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > maxChars * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/**
 * Jekyll's `excerpt_separator: "\n\n"`: the first text-bearing paragraph,
 * markdown-stripped and clamped. Skips code-only/image-only blocks.
 */
export function excerptFrom(body: string, maxChars = 200): string {
  const blocks = body.split(/\n\s*\n/);
  for (const block of blocks.slice(0, 4)) {
    const text = stripMarkdown(block);
    if (text.length >= 24) return truncateAtWord(text, maxChars);
  }
  return '';
}

/**
 * Jekyll's default `slugify` (lowercase, runs of non-letter/non-digit -> `-`,
 * trimmed) for archive anchor parity: `/tags/#notes`, `/categories/#statistics`.
 */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^\p{L}\p{Nd}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}
