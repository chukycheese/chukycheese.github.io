// Helpers shared by the build-time SEO endpoints (feed.xml, sitemap.xml,
// robots.txt) — issue #13, stage 5/5.

import { toDate } from './urls';

/** Origin without a trailing slash, e.g. `https://chukycheese.github.io`. */
export function siteOrigin(site: URL | undefined): string {
  return (site?.origin ?? 'https://chukycheese.github.io').replace(/\/+$/, '');
}

// XML 1.0 forbids most C0 control characters even inside CDATA. Some legacy
// post bodies contain stray control bytes (e.g. \x1d), which Jekyll's feed
// emitted verbatim; strip them so the Atom/sitemap XML parses cleanly.
const INVALID_XML_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

export function stripInvalidXmlChars(value: string): string {
  return value.replace(INVALID_XML_CHARS, '');
}

/** Escapes text for XML element bodies and attribute values. */
export function escapeXml(value: string): string {
  return stripInvalidXmlChars(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Wraps HTML in a CDATA section, splitting any embedded `]]>` safely. */
export function cdata(html: string): string {
  return `<![CDATA[${stripInvalidXmlChars(html).replace(/]]>/g, ']]]]><![CDATA[>')}]]>`;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * ISO-8601 timestamp in the site timezone (Asia/Seoul, +09:00).
 *
 * Front matter timestamps are parsed by js-yaml either as date-only
 * (midnight UTC) or as a wall-clock datetime in UTC; Jekyll treated the
 * former as local midnight and shifted the latter into Asia/Seoul. Mirror
 * both so existing posts keep the timestamps readers already saw.
 */
export function toSiteIso(value: Date | string | undefined): string {
  const date = toDate(value);
  const isMidnightUtc =
    date.getUTCHours() === 0 &&
    date.getUTCMinutes() === 0 &&
    date.getUTCSeconds() === 0 &&
    date.getUTCMilliseconds() === 0;
  const shifted = new Date(date.getTime() + (isMidnightUtc ? 0 : 9 * 60 * 60 * 1000));
  const y = shifted.getUTCFullYear();
  const m = pad(shifted.getUTCMonth() + 1);
  const d = pad(shifted.getUTCDate());
  const hh = pad(shifted.getUTCHours());
  const mm = pad(shifted.getUTCMinutes());
  const ss = pad(shifted.getUTCSeconds());
  return `${y}-${m}-${d}T${hh}:${mm}:${ss}+09:00`;
}
