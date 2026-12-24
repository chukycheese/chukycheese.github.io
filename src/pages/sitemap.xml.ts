// Build-time XML sitemap at `/sitemap.xml` (issue #13, stage 5/5 — replaces
// the jekyll-sitemap output).
//
// Includes every public HTML route: posts, notes (index + entries), the
// category/tag archives, paginated post pages, the `/search/` page, and the
// static HTML files carried over from the former Jekyll build (except
// 404.html, which Jekyll marked `sitemap: false`).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { noteUrl, postUrl, sortEntriesByDateDesc, toDate } from '../lib/urls';
import { totalPages } from '../lib/pagination';
import { escapeXml, siteOrigin, toSiteIso } from '../lib/seo';

interface SitemapUrl {
  loc: string;
  lastmod?: string;
}

/** Static HTML files from the Stage 1 inventory, excluding 404.html. */
function legacyStaticPages(): string[] {
  try {
    const inventoryPath = path.join(process.cwd(), 'docs', 'migration-url-inventory.json');
    const inventory = JSON.parse(readFileSync(inventoryPath, 'utf8')) as {
      routes?: { pages?: { other_pages?: string[] } };
    };
    return (inventory.routes?.pages?.other_pages ?? []).filter((route) => route !== '/404.html');
  } catch {
    return ['/googlee90b5295da6ab1d2.html'];
  }
}

export const GET: APIRoute = async ({ site }) => {
  const origin = siteOrigin(site);
  const posts = sortEntriesByDateDesc(await getCollection('posts'));
  const notes = sortEntriesByDateDesc(await getCollection('notes'));

  const urls: SitemapUrl[] = [{ loc: `${origin}/` }];

  for (const post of posts) {
    urls.push({
      loc: `${origin}${postUrl(post)}`,
      lastmod: toSiteIso(toDate(post.data.date)),
    });
  }

  urls.push({ loc: `${origin}/notes/` });
  for (const note of notes) {
    urls.push({
      loc: `${origin}${noteUrl(note)}`,
      lastmod: toSiteIso(toDate(note.data.date)),
    });
  }

  urls.push({ loc: `${origin}/categories/` });
  urls.push({ loc: `${origin}/tags/` });

  const pages = totalPages(posts.length);
  for (let page = 2; page <= pages; page += 1) {
    urls.push({ loc: `${origin}/page${page}/` });
  }

  urls.push({ loc: `${origin}/search/` });

  for (const route of legacyStaticPages()) {
    urls.push({ loc: `${origin}${route}` });
  }

  const body = urls
    .map(({ loc, lastmod }) =>
      ['<url>', `<loc>${escapeXml(loc)}</loc>`, lastmod ? `<lastmod>${lastmod}</lastmod>` : '', '</url>']
        .filter(Boolean)
        .join('\n')
    )
    .join('\n');

  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ' +
    'xsi:schemaLocation="http://www.sitemaps.org/schemas/sitemap/0.9 http://www.sitemaps.org/schemas/sitemap/0.9/sitemap.xsd" ' +
    'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    body +
    '\n</urlset>\n';

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
