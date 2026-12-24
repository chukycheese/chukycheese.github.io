#!/usr/bin/env python3
"""Export a URL/content inventory snapshot of the live Jekyll blog.

Reads a built `_site/` directory (run `bundle exec jekyll build` first) and
records every expected live URL so the Astro migration (issue #13, stages 2-5)
can later prove that no URL was dropped or broken.  The snapshot is
deterministic: identical `_site` input always produces an identical file.

What is captured
  pages        every HTML route.  `<dir>/index.html` becomes `/dir/`, a
               standalone `.html` (e.g. `404.html`) keeps its filename route.
               Routes are classified as posts / notes / archives / pagination /
               other by matching the `_posts/` and `_notes/` source slugs.
  feeds_misc   non-HTML files at the site root (feed.xml, sitemap.xml,
               ads.txt, favicon.ico, ...).
  counts       source counts: files under `_posts/` and `_notes/`, plus the
               route totals above.

Usage:
  python3 scripts/export_blog_inventory.py                # write snapshot
  python3 scripts/export_blog_inventory.py --check        # 0 if unchanged
Options:
  --site PATH     built site directory (default: _site)
  --output PATH   snapshot file to write/compare (default:
                  docs/migration-url-inventory.json)

Dependency-free: Python standard library only.  Exit codes:
  0 snapshot written / matches, 1 --check mismatch or missing _site,
  2 usage error.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from typing import Any

POST_EXTENSIONS = (".md", ".markdown", ".html")  # .html for permalink-published sources
_POST_NAME_RE = re.compile(r"^\d{4}-\d{2}-\d{2}-(.+)$")


def collect_routes(site_dir):
    """Walk the built site and return (html_routes, root_non_html) route lists."""
    if not os.path.isdir(site_dir):
        return None, None
    html_routes = []
    root_non_html = []
    for current, dirs, files in os.walk(site_dir):
        dirs[:] = sorted(d for d in dirs if not d.startswith("."))
        depth = os.path.relpath(current, site_dir).count(os.sep) if current != site_dir else 0
        for name in sorted(files):
            if name.startswith("."):
                continue
            rel = os.path.relpath(os.path.join(current, name), site_dir)
            posix = "/" + rel.replace(os.sep, "/")
            stem, ext = os.path.splitext(name)
            if ext == ".html":
                if stem == "index":
                    parent = os.path.dirname(posix)
                    html_routes.append("/" if parent == "/" else parent + "/")
                else:
                    html_routes.append(posix)
            elif depth == 0:
                root_non_html.append(posix)
    return html_routes, root_non_html


def source_slugs(content_dir, require_date):
    """Map source files in a Jekyll content dir to their URL path segment(s)."""
    slugs = set()
    if not os.path.isdir(content_dir):
        return slugs
    for current, dirs, files in os.walk(content_dir):
        dirs[:] = sorted(d for d in dirs if not d.startswith("."))
        for name in sorted(files):
            if name.startswith(".") or not name.endswith(POST_EXTENSIONS):
                continue
            stem = os.path.splitext(name)[0]
            if require_date:
                match = _POST_NAME_RE.match(stem)
                if not match:
                    continue
                slugs.add(match.group(1))
            else:
                slugs.add(stem)
    return slugs


def classify(html_routes, post_slugs, note_slugs):
    """Split routes into posts / notes / archives / pagination / other pages."""
    posts, notes, archives, pagination, others = [], [], [], [], []
    post_slugs = sorted(post_slugs)
    note_slugs = sorted(note_slugs)
    for route in html_routes:
        if route == "/" or re.match(r"^/page\d+/$", route):
            pagination.append(route)
        elif route.startswith(("/categories", "/category", "/tags", "/tag")):
            archives.append(route)
        elif route == "/notes/" or any(
            route.startswith("/notes/") and route.endswith(f"/{slug}/") for slug in note_slugs
        ):
            notes.append(route)
        elif any(route.endswith(f"/{slug}/") for slug in post_slugs):
            posts.append(route)
        else:
            others.append(route)
    return {
        "posts": posts,
        "notes": notes,
        "archives": archives,
        "pagination": pagination,
        "other_pages": others,
    }


def build_snapshot(site_dir):
    html_routes, root_non_html = collect_routes(site_dir)
    if html_routes is None:
        print(f"error: built site not found at {site_dir!r}; run "
              "`JEKYLL_ENV=production bundle exec jekyll build` first", file=sys.stderr)
        return None, 1
    post_slugs = source_slugs("_posts", require_date=True)
    note_slugs = source_slugs("_notes", require_date=False)
    classified = classify(html_routes, post_slugs, note_slugs)
    classified_counts = {key: len(value) for key, value in classified.items()}
    snapshot = {
        "schema": 1,
        "generated_by": "scripts/export_blog_inventory.py",
        "source_site": os.path.normpath(site_dir),
        "counts": {
            "source_posts": len(post_slugs),
            "source_notes": len(note_slugs),
            "routes_total": len(html_routes) + len(root_non_html),
            "routes_html": len(html_routes),
            "routes_feeds_misc": len(root_non_html),
            **classified_counts,
        },
        "routes": {"pages": classified, "feeds_misc": sorted(root_non_html)},
    }
    return snapshot, 0


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--site", default="_site", help="built _site directory")
    parser.add_argument("--output", default="docs/migration-url-inventory.json",
                        help="snapshot path to write or compare")
    parser.add_argument("--check", action="store_true",
                        help="exit 0 only if the snapshot already matches")
    args = parser.parse_args(argv)

    snapshot, code = build_snapshot(args.site)
    if snapshot is None:
        return code
    payload = json.dumps(snapshot, indent=2, sort_keys=True, ensure_ascii=False) + "\n"

    if args.check:
        try:
            with open(args.output, encoding="utf-8") as handle:
                current = handle.read()
        except OSError as err:
            print(f"MISMATCH: cannot read {args.output}: {err}", file=sys.stderr)
            return 1
        if current != payload:
            print(f"MISMATCH: {args.output} is out of date; regenerate it with "
                  "scripts/export_blog_inventory.py", file=sys.stderr)
            return 1
        print(f"OK: {args.output} matches the current _site inventory "
              f"({snapshot['counts']['routes_total']} routes, "
              f"{snapshot['counts']['source_posts']} posts, "
              f"{snapshot['counts']['source_notes']} notes)")
        return 0

    os.makedirs(os.path.dirname(args.output) or ".", exist_ok=True)
    with open(args.output, "w", encoding="utf-8") as handle:
        handle.write(payload)
    counts = snapshot["counts"]
    print(f"wrote {args.output}: {counts['routes_total']} routes "
          f"({counts['routes_html']} html, {counts['routes_feeds_misc']} feeds/misc), "
          f"{counts['source_posts']} posts, {counts['source_notes']} notes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
