// Build-time Atom feed at `/feed.xml` (issue #13, stage 5/5 — replaces the
// jekyll-feed output: 10 latest posts, full HTML content, same URL).
import type { APIRoute } from 'astro';
import { getCollection, render } from 'astro:content';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { entryTags, postCategories, postUrl, sortEntriesByDateDesc } from '../lib/urls';
import { cdata, escapeXml, siteOrigin, toSiteIso } from '../lib/seo';
import { SITE } from '../lib/site-config';

const FEED_POSTS_LIMIT = 10;

export const GET: APIRoute = async ({ site }) => {
  const origin = siteOrigin(site);
  const posts = sortEntriesByDateDesc(await getCollection('posts')).slice(0, FEED_POSTS_LIMIT);
  const container = await AstroContainer.create();

  const entries = [];
  for (const post of posts) {
    const { Content } = await render(post);
    const html = await container.renderToString(Content);
    const url = `${origin}${postUrl(post)}`;
    const iso = toSiteIso(post.data.date);
    const categories = [...new Set([...postCategories(post), ...entryTags(post)])];
    const summary = post.data.description?.trim() ?? '';

    entries.push(
      [
        '<entry>',
        `<title type="html">${escapeXml(post.data.title)}</title>`,
        `<link href="${escapeXml(url)}" rel="alternate" type="text/html" title="${escapeXml(post.data.title)}" />`,
        `<published>${iso}</published>`,
        `<updated>${iso}</updated>`,
        `<id>${escapeXml(url.replace(/\/$/, ''))}</id>`,
        `<content type="html" xml:base="${escapeXml(url)}">${cdata(html)}</content>`,
        `<author><name>${escapeXml(SITE.author)}</name><email>${escapeXml(SITE.authorEmail)}</email></author>`,
        ...categories.map((term) => `<category term="${escapeXml(term)}" />`),
        summary ? `<summary type="html">${cdata(summary)}</summary>` : '',
        '</entry>',
      ]
        .filter(Boolean)
        .join('')
    );
  }

  const feedUpdated = posts.length > 0 ? toSiteIso(posts[0].data.date) : new Date().toISOString();

  const xml =
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<feed xmlns="http://www.w3.org/2005/Atom">' +
    '<generator uri="https://astro.build/">Astro</generator>' +
    `<link href="${escapeXml(`${origin}/feed.xml`)}" rel="self" type="application/atom+xml" />` +
    `<link href="${escapeXml(`${origin}/`)}" rel="alternate" type="text/html" />` +
    `<updated>${feedUpdated}</updated>` +
    `<id>${escapeXml(`${origin}/feed.xml`)}</id>` +
    `<title type="html">${escapeXml(SITE.title)}</title>` +
    `<subtitle>${escapeXml(SITE.description)}</subtitle>` +
    `<author><name>${escapeXml(SITE.author)}</name><email>${escapeXml(SITE.authorEmail)}</email></author>` +
    entries.join('') +
    '</feed>\n';

  return new Response(xml, {
    headers: { 'Content-Type': 'application/atom+xml; charset=utf-8' },
  });
};
