// Custom content loader that reads Jekyll markdown straight from the repo
// (`_posts/`, `_notes/`) without duplicating or modifying it (issue #13,
// stage 2/5).
//
// Why not the stock `glob()` loader? The live Jekyll site's front matter
// uses constructs Astro's strict pipeline rejects (duplicate top-level keys,
// legacy EUC-KR percent-encoded image URLs). Jekyll renders this content
// fine today, so this loader parses front matter with Jekyll semantics
// (see tolerant-frontmatter.ts) and renders the untouched body through
// Astro's markdown pipeline, storing the HTML exactly like the stock glob
// loader does so `render(entry)` behaves identically.

import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Loader } from 'astro/loaders';
import { parseTolerantFrontmatter, splitFrontmatter } from './tolerant-frontmatter';

export interface JekyllLoaderOptions {
  /** Repo-root-relative directory to read, e.g. `../_posts` from `astro/`. */
  base: string;
  /** File extension to load. Jekyll's default markdown extension here is `.md`. */
  extension?: string;
}

export function jekyllMarkdownLoader({ base, extension = 'md' }: JekyllLoaderOptions): Loader {
  const name = `jekyll-markdown-${base.replace(/[^a-z0-9]+/gi, '-')}`;

  return {
    name,
    async load({ store, logger, config, parseData, renderMarkdown, generateDigest }) {
      const projectRoot = fileURLToPath(config.root);
      const dir = path.resolve(projectRoot, base);
      const files = readdirSync(dir)
        .filter((file) => file.toLowerCase().endsWith(`.${extension}`))
        .sort();

      if (files.length === 0) {
        logger.warn(`No .${extension} files found in ${base}`);
        return;
      }

      for (const file of files) {
        const filePath = path.join(dir, file);
        // The data store expects paths relative to the project root (`astro/`).
        const relativeFilePath = path.relative(projectRoot, filePath);
        const contents = readFileSync(filePath, 'utf-8');
        const id = file.slice(0, -1 * (extension.length + 1));

        const frontmatter = parseTolerantFrontmatter(contents);
        if (frontmatter === null) {
          logger.warn(`Skipping ${base}/${file}: no front matter`);
          continue;
        }

        // The schema in content.config.ts validates/normalises the data.
        const data = await parseData({ id, data: frontmatter, filePath: relativeFilePath });

        // Body = markdown after the front matter delimiters.
        const body = splitFrontmatter(contents).body.replace(/^\r?\n/, '');

        const digest = generateDigest(contents);
        const { html, metadata = {} } = await renderMarkdown(body);
        // Only RELATIVE image paths are advertised for asset-pipeline
        // rewriting (this content has none: images are remote URLs or
        // absolute `/images/...` paths served verbatim from the copied
        // repo assets). Remote/absolute URLs intentionally stay out of
        // `imagePaths` so `render(entry)` never routes through
        // astro:assets' sharp image service — output HTML keeps the exact
        // URLs the Jekyll site serves, which giscus and html-proofer rely on.
        const localImagePaths = Array.isArray(metadata.localImagePaths)
          ? metadata.localImagePaths
          : [];
        store.set({
          id,
          data,
          body,
          filePath: relativeFilePath,
          digest,
          rendered: {
            html,
            metadata: { ...metadata, imagePaths: localImagePaths },
          },
        });
      }

      logger.info(`Loaded ${files.length} entries from ${base}`);
    },
  };
}
