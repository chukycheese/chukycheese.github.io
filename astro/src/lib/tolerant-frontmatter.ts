// Tolerant front-matter parsing for the Jekyll markdown that Astro reads
// directly from `_posts/` and `_notes/` (issue #13, stage 2/5).
//
// Jekyll (Ruby Psych) accepts front matter that Astro's stock parsers
// reject. The live site builds fine, so the markdown stays untouched and
// this module adapts instead:
//
// 1. Duplicate top-level keys (e.g. `category:` twice in
//    2019-01-09-ancova.md) are legal for Psych — the last one wins. js-yaml
//    throws on them, so duplicate blocks are dropped before parsing.
// 2. js-yaml is then used for a standard YAML parse of the remaining text.

import yaml from 'js-yaml';

/**
 * Drops earlier duplicate top-level key blocks from raw YAML front matter,
 * keeping the last occurrence (Jekyll/Psych semantics). Blocks extend from
 * a `key:` line at column 0 to the next top-level `key:` line.
 */
export function dedupeFrontmatterKeys(rawFrontmatter: string): string {
  const lines = rawFrontmatter.split('\n');
  const keyRegex = /^[^\s#-][^:]*:(\s|$)/;

  // Top-level key lines: start at column 0, look like `key:` or `key: value`.
  const keyLines: { key: string; line: number }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length === 0 || line.startsWith(' ') || line.startsWith('\t')) continue;
    if (keyRegex.test(line)) keyLines.push({ key: line.slice(0, line.indexOf(':')), line: i });
  }

  const dropped = new Set<number>();
  // The last occurrence of each key wins; every earlier occurrence's block
  // (key line until the next top-level key line) is dropped.
  const lastOccurrenceLine = new Map<string, number>();
  for (const { key, line } of keyLines) lastOccurrenceLine.set(key, line);
  for (let k = 0; k < keyLines.length; k++) {
    const { key, line } = keyLines[k];
    if (lastOccurrenceLine.get(key) === line) continue; // final occurrence — keep
    const blockEnd = k + 1 < keyLines.length ? keyLines[k + 1].line : lines.length;
    for (let i = line; i < blockEnd; i++) dropped.add(i);
  }

  if (dropped.size === 0) return rawFrontmatter;
  return lines.filter((_, index) => !dropped.has(index)).join('\n');
}

/** Splits a markdown document into raw front matter and body. */
export function splitFrontmatter(contents: string): { rawFrontmatter: string; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(contents);
  if (!match) return { rawFrontmatter: '', body: contents };
  return { rawFrontmatter: match[1], body: contents.slice(match[0].length) };
}

/**
 * Parses front matter the way Jekyll does: duplicate keys collapse to the
 * last value, everything else is standard YAML. Returns `null` for files
 * without front matter.
 */
export function parseTolerantFrontmatter(contents: string): Record<string, unknown> | null {
  const { rawFrontmatter } = splitFrontmatter(contents);
  if (rawFrontmatter.trim().length === 0) return null;
  const deduped = dedupeFrontmatterKeys(rawFrontmatter);
  const parsed = yaml.load(deduped);
  return parsed === null || parsed === undefined ? null : (parsed as Record<string, unknown>);
}
