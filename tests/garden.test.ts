import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {
  buildGardenConnections,
  createGardenCatalog,
  extractOutboundReferences,
  loadGardenCatalogFromDisk,
  resolveWikilink,
  type GardenEntryMeta,
} from '../src/lib/garden';
import { remarkWikilinks } from '../src/lib/remark-wikilinks';
import { searchDocuments, type SearchDocument } from '../src/lib/search';

const SAMPLE_ENTRIES: GardenEntryMeta[] = [
  {
    kind: 'post',
    id: '2025-03-23-meaningful-metrics',
    slug: 'meaningful-metrics',
    url: '/data-analytics/meaningful-metrics/',
    title: '의미있는 지표 (North Star Metric)',
    date: '2025-03-23',
    updated: '2025-04-01',
    stage: 'evergreen',
    categories: ['data-analytics'],
    tags: ['metrics', 'growth'],
  },
  {
    kind: 'note',
    id: '2026-12-13-notes-layer',
    slug: 'notes-layer',
    url: '/notes/2026-12-13-notes-layer/',
    title: '노트 층 시작',
    date: '2026-12-13',
    stage: 'seedling',
    categories: [],
    tags: ['notes', 'growth'],
  },
  {
    kind: 'post',
    id: '2025-09-05-ab-test-is-ruining-statistics',
    slug: 'ab-test-is-ruining-statistics',
    url: '/statistics/ab-test-is-ruining-statistics/',
    title: 'A/B 테스트가 통계학을 망치고 있다',
    date: '2025-09-05',
    categories: ['statistics'],
    tags: ['ab-test', 'statistics'],
  },
];

test('resolveWikilink resolves slug, title, custom label, heading, and unresolved targets', () => {
  const catalog = createGardenCatalog(SAMPLE_ENTRIES);

  const bySlug = resolveWikilink('meaningful-metrics', catalog);
  assert.equal(bySlug.url, '/data-analytics/meaningful-metrics/');
  assert.equal(bySlug.label, '의미있는 지표 (North Star Metric)');

  const byTitle = resolveWikilink('노트 층 시작', catalog);
  assert.equal(byTitle.url, '/notes/2026-12-13-notes-layer/');
  assert.equal(byTitle.label, '노트 층 시작');

  const withAlias = resolveWikilink('meaningful-metrics#core|핵심 지표 글', catalog);
  assert.equal(withAlias.url, '/data-analytics/meaningful-metrics/#core');
  assert.equal(withAlias.label, '핵심 지표 글');

  const missing = resolveWikilink('future-topic|미래 노트', catalog);
  assert.equal(missing.url, null);
  assert.equal(missing.label, '미래 노트');
});

test('remarkWikilinks transforms prose wikilinks while protecting code, math, Liquid, and links', () => {
  const catalog = createGardenCatalog(SAMPLE_ENTRIES);
  const plugin = remarkWikilinks({ catalog });

  interface TestNode {
    type: string;
    value?: string;
    url?: string;
    children?: TestNode[];
  }

  const tree: TestNode = {
    type: 'root',
    children: [
      {
        type: 'paragraph',
        children: [
          {
            type: 'text',
            value:
              'See [[meaningful-metrics]] and [[notes-layer|노트 층]] and [[missing-note]]. Keep $$[[a]]$$ and $x[[0]]$ and {{ [[b]] }} and {% raw %}[[c]]{% endraw %}.',
          },
          { type: 'inlineCode', value: '[[meaningful-metrics]]' },
        ],
      },
      {
        type: 'code',
        value: '[[meaningful-metrics]]',
      },
      {
        type: 'link',
        url: 'https://example.com',
        children: [{ type: 'text', value: '[라벨] [[meaningful-metrics]]' }],
      },
    ],
  };

  plugin(tree);

  const paraChildren = tree.children![0].children!;
  const links = paraChildren.filter((n) => n.type === 'link');
  assert.equal(links.length, 2);
  assert.equal(links[0].url, '/data-analytics/meaningful-metrics/');
  assert.equal(links[0].children![0].value, '의미있는 지표 (North Star Metric)');
  assert.equal(links[1].url, '/notes/2026-12-13-notes-layer/');
  assert.equal(links[1].children![0].value, '노트 층');

  const unresolved = paraChildren.filter((n) => n.type === 'wikilinkUnresolved');
  assert.equal(unresolved.length, 1);
  assert.equal(unresolved[0].children![0].value, 'missing-note');

  // Protected inline spans remain intact in text nodes
  const textCombined = paraChildren
    .filter((n) => n.type === 'text')
    .map((n) => n.value)
    .join('');
  assert.match(textCombined, /\$\$\[\[a\]\]\$\$/);
  assert.match(textCombined, /\$x\[\[0\]\]\$/);
  assert.match(textCombined, /\{\{ \[\[b\]\] \}\}/);
  assert.match(textCombined, /\{% raw %\}\[\[c\]\]\{% endraw %\}/);

  // inlineCode, fenced code, and existing markdown link untouched
  assert.equal(paraChildren.at(-1)!.value, '[[meaningful-metrics]]');
  assert.equal(tree.children![1].value, '[[meaningful-metrics]]');
  assert.equal(
    tree.children![2].children![0].value,
    '[라벨] [[meaningful-metrics]]'
  );
});

test('extractOutboundReferences and buildGardenConnections compute backlinks and related entries', () => {
  const catalog = createGardenCatalog(SAMPLE_ENTRIES);
  const refs = extractOutboundReferences(
    [
      'Self link [[meaningful-metrics]] must be ignored.',
      'Links to [[notes-layer|노트]] and [AB](https://blog.chukycheese.dev/statistics/ab-test-is-ruining-statistics/).',
      '```js\nconst ignored = "[[notes-layer]]";\n```',
    ].join('\n'),
    catalog,
    '/data-analytics/meaningful-metrics/'
  );

  assert.equal(refs.length, 2);
  assert.deepEqual(
    refs.map((r) => r.targetUrl).sort(),
    ['/notes/2026-12-13-notes-layer/', '/statistics/ab-test-is-ruining-statistics/']
  );

  const legacyAutoRefs = extractOutboundReferences(
    'Legacy autolink <https://chukycheese.github.io/data-analytics/meaningful-metrics/>.',
    catalog,
    '/statistics/ab-test-is-ruining-statistics/'
  );
  assert.deepEqual(
    legacyAutoRefs.map((r) => r.targetUrl),
    ['/data-analytics/meaningful-metrics/']
  );

  const { backlinksByUrl, relatedByUrl } = buildGardenConnections([
    {
      meta: SAMPLE_ENTRIES[0],
      body: '[[notes-layer]] 를 참고하세요.',
    },
    {
      meta: SAMPLE_ENTRIES[1],
      body: '아직 다른 링크가 없는 노트입니다.',
    },
    {
      meta: SAMPLE_ENTRIES[2],
      body: '통계와 실험에 대한 글.',
    },
  ]);

  const noteBacklinks = backlinksByUrl.get('/notes/2026-12-13-notes-layer/') ?? [];
  assert.equal(noteBacklinks.length, 1);
  assert.equal(noteBacklinks[0].source.url, '/data-analytics/meaningful-metrics/');

  // Related for notes-layer shares 'growth' tag with meaningful-metrics,
  // but meaningful-metrics is already a backlink so it is excluded from Related.
  const noteRelated = relatedByUrl.get('/notes/2026-12-13-notes-layer/') ?? [];
  assert.equal(noteRelated.length, 0);
});

test('loadGardenCatalogFromDisk loads real repo posts and notes without error', () => {
  const repoRoot = path.resolve(process.cwd());
  const catalog = loadGardenCatalogFromDisk(repoRoot);
  assert.ok(catalog.items.length >= 47);
  assert.ok(catalog.byUrl.has('/notes/2026-12-13-notes-layer/'));
  assert.ok(catalog.byUrl.has('/data-analytics/meaningful-metrics/'));
});

test('searchDocuments matches Korean and English tokens, ranks titles higher, and filters kind', () => {
  const docs: SearchDocument[] = [
    {
      url: '/data-analytics/meaningful-metrics/',
      kind: 'post',
      title: '의미있는 지표 (North Star Metric)',
      date: '2025-03-23',
      categories: ['data-analytics'],
      tags: ['metrics'],
      excerpt: '제품 팀의 북극성 지표 설계',
      body: '듀오링고 사례와 함께 제품 지표를 살펴봅니다.',
    },
    {
      url: '/notes/2026-12-13-notes-layer/',
      kind: 'note',
      title: '노트 층 시작',
      date: '2026-12-13',
      stage: 'seedling',
      categories: [],
      tags: ['notes'],
      excerpt: '짧은 메모를 위한 노트 층',
      body: '조각 아이디어와 지표 메모를 남깁니다.',
    },
  ];

  const krHits = searchDocuments(docs, '지표', 'all');
  assert.equal(krHits.length, 2);
  assert.equal(krHits[0].doc.url, '/data-analytics/meaningful-metrics/');

  const multiTokenHits = searchDocuments(docs, '듀오링고 north', 'all');
  assert.equal(multiTokenHits.length, 1);
  assert.equal(multiTokenHits[0].doc.url, '/data-analytics/meaningful-metrics/');

  const noteOnlyHits = searchDocuments(docs, '지표', 'note');
  assert.equal(noteOnlyHits.length, 1);
  assert.equal(noteOnlyHits[0].doc.kind, 'note');
});
