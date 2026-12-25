// Astro Content Collections (issue #13, stage 2/5).
//
// The Jekyll source of truth stays untouched: `posts` and `notes` read the
// repo's existing `_posts/` and `_notes/` directories directly through a
// custom loader (`_posts`, `_notes` — relative to the project root),
// so there is no duplicated markdown anywhere.
//
// The custom loader (not the stock `glob()` loader) is needed because the
// live site's front matter uses constructs Jekyll accepts but Astro's strict
// pipeline rejects — duplicate top-level keys (2019-01-09-ancova.md) and
// legacy EUC-KR percent-encoded image URLs
// (2019-01-03-ch9_regression_analysis.md). See src/lib/jekyll-loader.ts.
//
// Schemas are deliberately tolerant:
// - Unknown front-matter keys are stripped rather than rejected, so a new
//   Jekyll field never breaks `astro build`. (Historical note: `scategory` in
//   2019-01-09-aic.md was a front-matter typo that Jekyll ignored, leaving
//   the post at `/aic/`; the typo is now fixed to `category` and the former
//   URL is kept alive by the Astro `redirects` entry for `/aic/`.)
// - Jekyll accepts scalars where Astro users write lists (`category: foo`)
//   and vice versa (`category:\n  - foo`), so both shapes are allowed and
//   normalised in src/lib/urls.ts.
// - Dates may arrive as YAML `Date` objects or strings (`2019-01-09
//   23:00:00`); normalised with toDate() in src/lib/urls.ts.
//
// Implementation note: only zod combinators the Astro type generator can
// introspect are used (no z.preprocess/z.transform), so `.astro/types.d.ts`
// reflects the real shapes and `astro check` stays honest.

import { defineCollection, z } from 'astro:content';
import { jekyllMarkdownLoader } from './lib/jekyll-loader';

/** Jekyll dates: YAML timestamps parse to `Date`, but strings are tolerated. */
const flexibleDate = z.union([z.date(), z.string()]);

/** Jekyll's `category`/`tag` fields: string or list, both legal. */
const flexibleStringList = z.union([z.string(), z.array(z.string())]);

/** Optional Digital Garden fields for later stages. */
const gardenFields = {
  updated: flexibleDate.optional(),
  stage: z.enum(['seedling', 'budding', 'evergreen']).optional(),
};

const posts = defineCollection({
  loader: jekyllMarkdownLoader({ base: '_posts' }),
  schema: z.object({
    title: z.string(),
    date: flexibleDate,
    description: z.string().optional(),
    category: flexibleStringList.optional(),
    categories: flexibleStringList.optional(),
    tag: flexibleStringList.optional(),
    tags: flexibleStringList.optional(),
    layout: z.string().optional(),
    toc: z.boolean().optional(),
    toc_sticky: z.boolean().optional(),
    mathjax: z.boolean().optional(),
    comment: z.boolean().optional(),
    source: z.string().optional(),
    ...gardenFields,
  }),
});

const notes = defineCollection({
  loader: jekyllMarkdownLoader({ base: '_notes' }),
  schema: z.object({
    title: z.string(),
    date: flexibleDate,
    tag: flexibleStringList.optional(),
    tags: flexibleStringList.optional(),
    ...gardenFields,
  }),
});

export const collections = { posts, notes };
