// Build-time `/robots.txt` (issue #13, stage 5/5 — replaces the file
// jekyll-sitemap generated, pointing crawlers at the sitemap).
import type { APIRoute } from 'astro';
import { siteOrigin } from '../lib/seo';

export const GET: APIRoute = ({ site }) => {
  const origin = siteOrigin(site);
  const body = `Sitemap: ${origin}/sitemap.xml\n`;
  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
