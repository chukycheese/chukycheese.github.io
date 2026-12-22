# Chuky's blog

## CI checks

### Blog post meta descriptions

`scripts/check_meta_descriptions.py` (stdlib-only Python, no dependencies) validates the
front-matter `description:` of every post in `_posts/`.

- **Scope** — the entire `_posts/` corpus is checked on every run, so a new post's
  description is also compared against all existing posts for duplicates. `_notes/` is a
  separate collection of short memos that intentionally have no per-note description, so
  it is out of scope. (All posts on `master` already had unique, non-empty descriptions
  when this check was introduced, so full-corpus checking was chosen over a
  changed-files-only mode.)
- **Fails on** — a missing `description:` key (`missing`), an empty / whitespace-only /
  non-string description (`blank`), or a trimmed description identical to another post's
  (`duplicate`, with the conflicting files listed).
- **Run locally**
  ```sh
  python3 scripts/check_meta_descriptions.py
  ```
- **Unit tests** (also run in CI before the validator)
  ```sh
  python3 -m unittest discover -s tests
  ```

Both commands run as the `meta-descriptions` job in `.github/workflows/ci.yml`, alongside
the existing Jekyll build + `html-proofer` job.
