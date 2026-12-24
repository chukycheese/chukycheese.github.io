// Bridges Astro content collections (`posts` + `notes`) with the pure
// Digital Garden graph builder in `./garden` (issue #13, stage 4/5).

import { getCollection } from 'astro:content';
import {
  buildGardenConnections,
  type GardenConnections,
  type GardenEntryMeta,
} from './garden';
import {
  entryTags,
  formatDate,
  formatUpdatedDate,
  noteUrl,
  postCategories,
  postSlug,
  postUrl,
  stripDatePrefix,
  type NoteEntry,
  type PostEntry,
} from './urls';

export type AnyGardenEntry =
  | { kind: 'post'; entry: PostEntry }
  | { kind: 'note'; entry: NoteEntry };

export function toGardenEntryMeta(item: AnyGardenEntry): GardenEntryMeta {
  if (item.kind === 'post') {
    const post = item.entry;
    return {
      kind: 'post',
      id: post.id,
      slug: postSlug(post),
      url: postUrl(post),
      title: post.data.title,
      date: formatDate(post.data.date),
      updated: formatUpdatedDate(post),
      stage: post.data.stage,
      categories: postCategories(post),
      tags: entryTags(post),
    };
  }

  const note = item.entry;
  return {
    kind: 'note',
    id: note.id,
    slug: stripDatePrefix(note.id),
    url: noteUrl(note),
    title: note.data.title,
    date: formatDate(note.data.date),
    updated: formatUpdatedDate(note),
    stage: note.data.stage,
    categories: [],
    tags: entryTags(note),
  };
}

let cachedPromise: Promise<GardenConnections> | null = null;

/**
 * Computes (and caches for the build) backlinks and related entries across all
 * posts and notes in the Astro content store.
 */
export function getGardenConnections(): Promise<GardenConnections> {
  if (import.meta.env.DEV) {
    return computeConnections();
  }
  if (!cachedPromise) {
    cachedPromise = computeConnections();
  }
  return cachedPromise;
}

async function computeConnections(): Promise<GardenConnections> {
  const [posts, notes] = await Promise.all([
    getCollection('posts'),
    getCollection('notes'),
  ]);

  const combined = [
    ...posts.map((entry) => ({
      meta: toGardenEntryMeta({ kind: 'post', entry }),
      body: entry.body ?? '',
    })),
    ...notes.map((entry) => ({
      meta: toGardenEntryMeta({ kind: 'note', entry }),
      body: entry.body ?? '',
    })),
  ];

  return buildGardenConnections(combined);
}
