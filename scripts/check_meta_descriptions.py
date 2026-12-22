#!/usr/bin/env python3
"""Check Jekyll blog posts for missing, blank, or duplicate meta descriptions.

The site's SEO include (`_includes/seo.html`) resolves the meta description as
`page.description | default: page.excerpt | default: site.description`.  Relying
on the auto-generated excerpt makes search/social snippets repetitive, so every
published post must declare its own `description` in the front matter.

Scope: every file Jekyll treats as a post under `_posts/` (recursively, with a
post extension).  The whole corpus is checked on every run, so duplicates
against *existing* posts are caught too.  `_notes/` is a separate collection of
short memos that intentionally have no per-note description, so it is out of
scope.

Fails the run when any post has:
  missing    no front matter, or no top-level `description:` key
  blank      `description` empty, whitespace-only, or not a plain string
  duplicate  trimmed `description` equals another post's trimmed `description`

Dependency-free: Python standard library only.  Exit codes:
  0 all posts pass, 1 problems found, 2 usage error.
"""

from __future__ import annotations

import argparse
import os
import re
import sys
from typing import NamedTuple

POST_EXTENSIONS = (".md", ".markdown", ".html")
MAX_SNIPPET_LEN = 100

# Sentinel for a `description` that parses to a nested mapping/sequence.
NON_STRING = object()

_FRONT_MATTER_DELIM = "---"
_KEY_RE = re.compile(r"^([^\s:#][^:]*?)\s*:(.*)$")
_BLOCK_SCALAR_RE = re.compile(r"^[|>][0-9+-]*$")
_NESTED_KEY_RE = re.compile(r"^[^\s:#][^:]*:(\s|$)")
_COMMENT_RE = re.compile(r"(?<=\s)#.*$")


class Problem(NamedTuple):
    path: str
    reason: str  # "missing" | "blank" | "duplicate"
    message: str
    conflicts: tuple[str, ...] = ()


# --------------------------------------------------------------------------
# Minimal YAML-subset front matter parsing (standard library only)
# --------------------------------------------------------------------------

def split_front_matter(text):
    """Return the front matter block (delimiters stripped) or None.

    Jekyll only recognises front matter when the file's first line is exactly
    `---` and a later line closes the block; anything else is treated here as
    "no front matter".
    """
    lines = text.splitlines()
    if not lines or lines[0].strip() != _FRONT_MATTER_DELIM:
        return None
    for index in range(1, len(lines)):
        if lines[index].strip() == _FRONT_MATTER_DELIM:
            return "\n".join(lines[1:index])
    return None  # unclosed front matter -> treated as absent


def parse_top_level(front_matter):
    """Parse top-level front matter keys into ``{key: value}``.

    Values are returned as strings; keys whose value is a nested mapping or
    sequence map to the ``NON_STRING`` sentinel.  This deliberately supports
    only the common front matter shapes: plain/quoted scalars, block scalars,
    comments, and nested blocks (skipped, not interpreted).
    """
    entries = {}
    lines = front_matter.splitlines()
    i = 0
    while i < len(lines):
        line = lines[i]
        i += 1
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if line[0] in " \t":
            continue  # nested content of a previously skipped key
        match = _KEY_RE.match(line)
        if not match:
            continue
        key = match.group(1).strip().strip("'\"")
        entries[key], i = _parse_value(lines, i, match.group(2), key_indent=0)
    return entries


def _parse_value(lines, i, rest, key_indent):
    """Parse the value part of a key line; return ``(value, next_index)``.

    Consumes any continuation/block lines that belong to the value.
    """
    rest_stripped = rest.strip()
    if _BLOCK_SCALAR_RE.match(rest_stripped):
        return _read_block_scalar(lines, i, key_indent, style=rest_stripped[0])
    return _read_inline_scalar(lines, i, rest, key_indent)


def _read_block_scalar(lines, i, key_indent, style):
    """Read a ``|``/``>`` block scalar; return ``(value, next_index)``."""
    body = []
    block_indent = None
    while i < len(lines):
        line = lines[i]
        if not line.strip():
            body.append("")
            i += 1
            continue
        indent = len(line) - len(line.lstrip(" "))
        if indent <= key_indent:
            break
        if block_indent is None:
            block_indent = indent
        body.append(line[block_indent:] if len(line) >= block_indent else line.lstrip())
        i += 1
    while body and not body[-1].strip():
        body.pop()
    if style == ">":  # folded: single newlines become spaces
        value = ""
        for idx, part in enumerate(body):
            if not part:
                value += "\n"
                continue
            value += part
            if idx + 1 < len(body) and body[idx + 1]:
                value += " "
    else:
        value = "\n".join(body)
    return value, i


def _read_inline_scalar(lines, i, rest, key_indent):
    """Read a plain or quoted scalar starting on a key line."""
    rest_lstripped = rest.lstrip()
    if rest_lstripped[:1] in ('"', "'"):
        return _read_quoted_scalar(lines, i, rest_lstripped)
    value = _strip_comment(rest_lstripped)
    if value == "":
        return _read_after_empty_value(lines, i, key_indent)
    # Fold plain-scalar continuation lines (deeper indent, not a new key).
    parts = [value]
    while i < len(lines):
        line = lines[i]
        content = line.strip()
        if not content or content.startswith("#"):
            break
        if len(line) - len(line.lstrip(" \t")) <= key_indent:
            break
        if _NESTED_KEY_RE.match(content) or content.startswith("- "):
            break
        parts.append(content)
        i += 1
    return " ".join(parts), i


def _read_after_empty_value(lines, i, key_indent):
    """Handle ``key:`` with nothing after the colon.

    Deeper-indented lines are either a nested structure (mapping/sequence ->
    ``NON_STRING``) or a plain multi-line scalar.
    """
    parts = []
    while i < len(lines):
        line = lines[i]
        content = line.strip()
        if not content:
            i += 1
            continue
        if content.startswith("#"):
            i += 1
            continue
        if len(line) - len(line.lstrip(" \t")) <= key_indent:
            break
        if _NESTED_KEY_RE.match(content) or content.startswith("- "):
            return NON_STRING, i
        parts.append(content)
        i += 1
    return " ".join(parts), i


def _read_quoted_scalar(lines, i, first):
    """Read a single/double-quoted scalar that may span lines."""
    quote = first[0]
    buf = first[1:]
    while True:
        end = _closing_quote_index(buf, quote)
        if end is not None:
            return _unescape(buf[:end], quote), i
        if i >= len(lines):
            return buf.rstrip(), i  # unterminated quote: best effort
        buf += " " + lines[i].strip()
        i += 1


def _closing_quote_index(buf, quote):
    """Index of the closing quote in ``buf``, or None."""
    idx = 0
    while idx < len(buf):
        char = buf[idx]
        if quote == '"' and char == "\\":
            idx += 2
            continue
        if char == quote:
            if quote == "'" and buf[idx:idx + 2] == "''":
                idx += 2
                continue
            return idx
        idx += 1
    return None


def _unescape(value, quote):
    if quote == "'":
        return value.replace("''", "'")
    for escapee, replacement in (('\\"', '"'), ("\\\\", "\\"), ("\\n", " ")):
        value = value.replace(escapee, replacement)
    return value


def _strip_comment(text):
    """Drop a trailing ``# comment`` (YAML comments need preceding whitespace)."""
    if text.lstrip().startswith("#"):
        return ""
    return _COMMENT_RE.sub("", text, count=1).rstrip()


# --------------------------------------------------------------------------
# Validation
# --------------------------------------------------------------------------

def find_post_files(posts_dir):
    """Return sorted paths of post files under ``posts_dir`` (recursive)."""
    files = []
    for root, dirnames, filenames in os.walk(posts_dir):
        dirnames[:] = sorted(d for d in dirnames if not d.startswith("."))
        for name in sorted(filenames):
            if name.startswith("."):
                continue
            if name.lower().endswith(POST_EXTENSIONS):
                files.append(os.path.join(root, name))
    return files


def collect_problems(posts_dir):
    """Return a list of :class:`Problem` for every post that violates a rule."""
    problems = []
    ok_records = []
    for path in find_post_files(posts_dir):
        try:
            with open(path, "r", encoding="utf-8") as fh:
                text = fh.read()
        except (OSError, UnicodeDecodeError) as exc:
            problems.append(Problem(path, "missing", f"cannot read file: {exc}"))
            continue
        front_matter = split_front_matter(text)
        if front_matter is None:
            problems.append(Problem(path, "missing",
                                    "no front matter block (file must start with a `--- ... ---` block)"))
            continue
        entries = parse_top_level(front_matter)
        if "description" not in entries:
            problems.append(Problem(path, "missing", "no `description:` in front matter"))
            continue
        value = entries["description"]
        if value is NON_STRING:
            problems.append(Problem(path, "blank",
                                    "`description` is a nested mapping/sequence, not a string"))
            continue
        if not value.strip():
            problems.append(Problem(path, "blank", "`description` is empty or whitespace-only"))
            continue
        ok_records.append((path, value.strip()))

    groups = {}
    for path, trimmed in ok_records:
        groups.setdefault(trimmed, []).append(path)
    for trimmed, paths in groups.items():
        if len(paths) == 1:
            continue
        for path in paths:
            others = tuple(sorted(p for p in paths if p != path))
            problems.append(Problem(
                path,
                "duplicate",
                "trimmed description matches %s: %s (\"%s\")" % (
                    _plural_posts(len(others)), ", ".join(others), _snippet(trimmed)),
                others,
            ))
    return problems


def _snippet(text):
    if len(text) <= MAX_SNIPPET_LEN:
        return text
    return text[:MAX_SNIPPET_LEN] + "..."


def _plural_posts(count):
    return "1 other post" if count == 1 else "%d other posts" % count


def format_problem(problem):
    return "FAIL [%s] %s: %s" % (problem.reason, problem.path, problem.message)


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Check blog posts for missing, blank, or duplicate meta descriptions.")
    parser.add_argument("--posts-dir", default="_posts",
                        help="directory containing Jekyll posts (default: _posts)")
    args = parser.parse_args(argv)
    if not os.path.isdir(args.posts_dir):
        print("error: posts directory not found: %s" % args.posts_dir, file=sys.stderr)
        return 2
    problems = collect_problems(args.posts_dir)
    total = len(find_post_files(args.posts_dir))
    if problems:
        for problem in problems:
            print(format_problem(problem))
        print()
        print("%d problem(s) found across %d post(s) in %s."
              % (len(problems), total, args.posts_dir))
        return 1
    print("OK: %d post(s) in %s have unique, non-empty meta descriptions."
          % (total, args.posts_dir))
    return 0


if __name__ == "__main__":
    sys.exit(main())
