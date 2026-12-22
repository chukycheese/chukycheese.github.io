"""Unit tests for scripts/check_meta_descriptions.py (run: python3 -m unittest discover -s tests)."""

import io
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO_ROOT / "scripts"))

import check_meta_descriptions as checker  # noqa: E402


def make_post(title, description=None, body="Body text."):
    """Build a post file body; `description` is the raw text after `description:`."""
    lines = ["---", "layout: post", 'title: "%s"' % title, "date: 2026-01-01"]
    if description is not None:
        lines.append("description: %s" % description)
    lines += ["---", "", body, ""]
    return "\n".join(lines)


class CheckerTestCase(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.posts_dir = Path(self._tmp.name)

    def write(self, name, text):
        path = self.posts_dir / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        return str(path)

    def run_checker(self):
        return checker.collect_problems(str(self.posts_dir))

    def run_main(self):
        out = io.StringIO()
        with redirect_stdout(out):
            code = checker.main(["--posts-dir", str(self.posts_dir)])
        return code, out.getvalue()

    def by_file(self, problems):
        return {p.path: p for p in problems}


class PassingCases(CheckerTestCase):
    def test_valid_unique_descriptions_pass(self):
        self.write("a.md", make_post("A", description='"First post about stats."'))
        self.write("b.md", make_post("B", description="Second post about growth."))
        problems = self.run_checker()
        self.assertEqual(problems, [])
        code, out = self.run_main()
        self.assertEqual(code, 0)
        self.assertIn("OK: 2 post(s)", out)

    def test_empty_posts_dir_passes(self):
        self.assertEqual(self.run_checker(), [])
        code, out = self.run_main()
        self.assertEqual(code, 0)
        self.assertIn("OK: 0 post(s)", out)

    def test_multiline_and_block_scalar_descriptions_parse(self):
        self.write("a.md", make_post("A", description='"Line one\n  line two"'))
        self.write("b.md", make_post("B", description=">-\n  Folded description\n  spans lines."))
        self.write("c.md", make_post("C", description="|-\n  Literal description\n  spans lines."))
        self.assertEqual(self.run_checker(), [])

    def test_trailing_comment_is_not_part_of_description(self):
        self.write("a.md", make_post("A", description="Real description # not comment"))  # no space before #: part of value
        self.write("b.md", make_post("B", description="Other description"))
        self.assertEqual(self.run_checker(), [])

    def test_subdirectory_posts_are_checked(self):
        self.write("2026/sub/nested.md", make_post("Nested"))  # missing description
        problems = self.run_checker()
        self.assertEqual([p.reason for p in problems], ["missing"])
        self.assertIn("nested.md", problems[0].path)

    def test_non_post_files_are_ignored(self):
        self.write("notes.txt", "description: ")
        self.write(".hidden.md", make_post("Hidden"))
        self.assertEqual(self.run_checker(), [])


class FailingCases(CheckerTestCase):
    def test_missing_description_reports_missing(self):
        path = self.write("a.md", make_post("A"))
        problems = self.run_checker()
        self.assertEqual(len(problems), 1)
        self.assertEqual(problems[0].reason, "missing")
        self.assertEqual(problems[0].path, path)
        self.assertIn("description", problems[0].message)
        code, out = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("FAIL [missing]", out)
        self.assertIn("a.md", out)

    def test_absent_front_matter_reports_missing(self):
        path = self.write("a.md", "Just some body text without front matter.\n")
        problems = self.run_checker()
        self.assertEqual([p.reason for p in problems], ["missing"])
        self.assertEqual(problems[0].path, path)

    def test_unclosed_front_matter_reports_missing(self):
        self.write("a.md", "---\ntitle: A\nsome body\n")
        self.assertEqual([p.reason for p in self.run_checker()], ["missing"])

    def test_empty_description_reports_blank(self):
        self.write("a.md", make_post("A", description='""'))
        self.write("b.md", make_post("B", description="''"))
        self.write("c.md", make_post("C", description=""))
        problems = self.run_checker()
        self.assertEqual([p.reason for p in problems], ["blank", "blank", "blank"])
        self.assertEqual(len(problems), 3)

    def test_whitespace_only_description_reports_blank(self):
        self.write("a.md", make_post("A", description='"   "'))
        self.write("b.md", make_post("B", description='" \t "'))
        problems = self.run_checker()
        self.assertEqual([p.reason for p in problems], ["blank", "blank"])

    def test_description_key_with_nested_value_reports_blank(self):
        self.write("a.md", "---\ntitle: A\ndescription:\n  nested: value\n---\n\nBody.\n")
        problems = self.run_checker()
        self.assertEqual([p.reason for p in problems], ["blank"])

    def test_exact_duplicate_reports_duplicate_with_both_paths(self):
        path_a = self.write("a.md", make_post("A", description="Same description here."))
        path_b = self.write("b.md", make_post("B", description="Same description here."))
        problems = self.run_checker()
        self.assertEqual(len(problems), 2)
        self.assertEqual({p.reason for p in problems}, {"duplicate"})
        by_file = self.by_file(problems)
        self.assertEqual(by_file[path_a].conflicts, (path_b,))
        self.assertEqual(by_file[path_b].conflicts, (path_a,))
        code, out = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("FAIL [duplicate]", out)
        self.assertIn(path_a, out)
        self.assertIn(path_b, out)

    def test_duplicate_ignores_surrounding_whitespace(self):
        self.write("a.md", make_post("A", description="Trimmed duplicate."))
        self.write("b.md", make_post("B", description='"   Trimmed duplicate.   "'))
        problems = self.run_checker()
        self.assertEqual([p.reason for p in problems], ["duplicate", "duplicate"])

    def test_duplicate_ignores_quoting_style(self):
        self.write("a.md", make_post("A", description="Quoted vs plain."))
        self.write("b.md", make_post("B", description='"Quoted vs plain."'))
        self.assertEqual([p.reason for p in self.run_checker()], ["duplicate", "duplicate"])

    def test_duplicate_ignores_internal_line_folding(self):
        self.write("a.md", make_post("A", description='"One two three."'))
        self.write("b.md", make_post("B", description='"One\n  two three."'))
        self.assertEqual([p.reason for p in self.run_checker()], ["duplicate", "duplicate"])

    def test_new_post_duplicate_against_existing_corpus_is_caught(self):
        self.write("2020-old.md", make_post("Old", description="Existing published description."))
        self.write("2026-new.md", make_post("New", description="Existing published description."))
        self.write("2026-other.md", make_post("Other", description="Something else entirely."))
        problems = self.run_checker()
        self.assertEqual(len(problems), 2)
        self.assertEqual({p.reason for p in problems}, {"duplicate"})

    def test_multiple_problems_are_all_reported(self):
        self.write("missing.md", make_post("M"))
        self.write("blank.md", make_post("B", description="   "))
        self.write("dup1.md", make_post("D1", description="Dup."))
        self.write("dup2.md", make_post("D2", description="Dup."))
        self.write("ok.md", make_post("OK", description="Fine and unique."))
        problems = self.run_checker()
        self.assertEqual(sorted(p.reason for p in problems),
                         ["blank", "duplicate", "duplicate", "missing"])
        code, _ = self.run_main()
        self.assertEqual(code, 1)


if __name__ == "__main__":
    unittest.main()
