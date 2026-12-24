// Remark plugin for Digital Garden [[wikilinks]] (issue #13, stage 4/5).
//
// Supports:
//   [[slug]]
//   [[title]]
//   [[slug|custom label]]
//   [[slug#heading|custom label]]
//
// Safety guarantees:
// - Never transforms inside code blocks, inline code, existing links, images,
//   HTML nodes, or math nodes.
// - Also guards inline prose against Liquid tags (`{% ... %}`, `{{ ... }}`),
//   LaTeX math (`$$...$$`, `$...$`), escaped `\[[...]]`, and `![[...]]`.
// - Unresolved wikilinks render as `<span class="wikilink wikilink--unresolved">`
//   so they never produce broken `<a href>` targets.

import {
  loadGardenCatalogFromDisk,
  resolveWikilink,
  type GardenCatalog,
} from './garden';

interface MdastNode {
  type: string;
  value?: string;
  url?: string;
  children?: MdastNode[];
  data?: Record<string, unknown>;
}

export interface RemarkWikilinksOptions {
  /** Absolute path to the repo root containing `_posts/` and `_notes/`. */
  repoRoot?: string;
  /** Optional explicit catalog (mainly for unit tests). */
  catalog?: GardenCatalog;
}

const SKIP_NODE_TYPES = new Set([
  'code',
  'inlineCode',
  'html',
  'link',
  'linkReference',
  'image',
  'imageReference',
  'definition',
  'math',
  'inlineMath',
]);

// Left-to-right tokenizer on text nodes: protects Liquid, math, escaped
// `\[[`, and `![[` embeds before matching `[[...]]`.
const TEXT_TOKEN_RE =
  /\{%\s*raw\s*%\}[\s\S]*?\{%\s*endraw\s*%\}|\{%[\s\S]*?%\}|\{\{[\s\S]*?\}\}|\$\$[\s\S]*?\$\$|\$(?!\s)[^$\n]+?(?<!\s)\$|\\\[\[|!\[\[|\[\[([^[\]\n]+?)\]\]/g;

function splitTextWithWikilinks(value: string, catalog: GardenCatalog): MdastNode[] | null {
  if (!value.includes('[[')) return null;

  const nodes: MdastNode[] = [];
  let cursor = 0;
  let matched = false;

  TEXT_TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TEXT_TOKEN_RE.exec(value)) !== null) {
    const inner = m[1];
    if (inner === undefined) {
      // Protected Liquid / math / escaped bracket / image embed — keep as plain text
      continue;
    }

    matched = true;
    if (m.index > cursor) {
      nodes.push({ type: 'text', value: value.slice(cursor, m.index) });
    }

    const resolved = resolveWikilink(inner, catalog);
    if (resolved.url) {
      nodes.push({
        type: 'link',
        url: resolved.url,
        data: { hProperties: { className: ['wikilink'] } },
        children: [{ type: 'text', value: resolved.label }],
      });
    } else {
      nodes.push({
        type: 'wikilinkUnresolved',
        data: {
          hName: 'span',
          hProperties: { className: ['wikilink', 'wikilink--unresolved'] },
        },
        children: [{ type: 'text', value: resolved.label }],
      });
    }

    cursor = m.index + m[0].length;
  }

  if (!matched) return null;
  if (cursor < value.length) {
    nodes.push({ type: 'text', value: value.slice(cursor) });
  }
  return nodes;
}

function transformTree(node: MdastNode, catalog: GardenCatalog): void {
  if (SKIP_NODE_TYPES.has(node.type) || !Array.isArray(node.children)) return;

  const nextChildren: MdastNode[] = [];
  for (const child of node.children) {
    if (child.type === 'text' && typeof child.value === 'string') {
      const replacement = splitTextWithWikilinks(child.value, catalog);
      if (replacement) {
        nextChildren.push(...replacement);
        continue;
      }
    } else {
      transformTree(child, catalog);
    }
    nextChildren.push(child);
  }
  node.children = nextChildren;
}

export function remarkWikilinks(options: RemarkWikilinksOptions = {}) {
  // Accept generic MDAST root object so Astro's `RemarkPlugin` typing matches
  // without requiring `@types/mdast` as a direct dependency.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return function transformer(tree: any): void {
    const catalog =
      options.catalog ??
      (options.repoRoot ? loadGardenCatalogFromDisk(options.repoRoot) : null);
    if (!catalog || !tree || typeof tree !== 'object') return;
    transformTree(tree as MdastNode, catalog);
  };
}
