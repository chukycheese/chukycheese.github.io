// Build-time static JSON search index (issue #13, stage 4/5).
// Emits `/search-index.json` into `dist/` for client-side Korean + English search.
import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import type { SearchDocument } from '../lib/search';
import { excerptFrom, readingMinutes, stripMarkdownForSearch } from '../lib/text';
import {
  entryTags,
  formatDate,
  formatUpdatedDate,
  noteUrl,
  postCategories,
  postUrl,
  toDate,
} from '../lib/urls';

export const GET: APIRoute = async () => {
  const [posts, notes] = await Promise.all([
    getCollection('posts'),
    getCollection('notes'),
  ]);

  const docs: Array<{ sortTime: number; doc: SearchDocument }> = [
    ...posts.map((post) => {
      const body = post.body ?? '';
      return {
        sortTime: toDate(post.data.date).getTime(),
        doc: {
          url: postUrl(post),
          kind: 'post' as const,
          title: post.data.title,
          date: formatDate(post.data.date),
          updated: formatUpdatedDate(post),
          stage: post.data.stage,
          minutes: readingMinutes(body),
          categories: postCategories(post),
          tags: entryTags(post),
          excerpt: post.data.description?.trim() || excerptFrom(body, 220),
          body: stripMarkdownForSearch(body),
        },
      };
    }),
    ...notes.map((note) => {
      const body = note.body ?? '';
      return {
        sortTime: toDate(note.data.date).getTime(),
        doc: {
          url: noteUrl(note),
          kind: 'note' as const,
          title: note.data.title,
          date: formatDate(note.data.date),
          updated: formatUpdatedDate(note),
          stage: note.data.stage,
          categories: [],
          tags: entryTags(note),
          excerpt: excerptFrom(body, 220),
          body: stripMarkdownForSearch(body),
        },
      };
    }),
  ];

  docs.sort((a, b) => b.sortTime - a.sortTime || a.doc.url.localeCompare(b.doc.url));

  return new Response(JSON.stringify(docs.map((item) => item.doc)), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
};
