"""Contracts of the compiled site: the page readers load, its offline cache and its thumbnails."""

import http.client
import importlib.util
import io
import json
import re
import subprocess
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from scripts import fetch_thumbnails


REPO_ROOT = Path(__file__).resolve().parents[1]


class ServedPageTests(unittest.TestCase):
    """The generated index.html must be readable before any script or JSON arrives."""

    @classmethod
    def setUpClass(cls):
        cls.page = (REPO_ROOT / "index.html").read_text(encoding="utf-8")
        cls.source = (REPO_ROOT / "web" / "index.html").read_text(encoding="utf-8")
        cls.manifest = json.loads((REPO_ROOT / "papers.json").read_text(encoding="utf-8"))
        cls.papers = [
            paper
            for chunk in cls.manifest["paper_chunks"]
            for paper in json.loads((REPO_ROOT / chunk["path"]).read_text(encoding="utf-8"))["papers"]
        ]

    def test_first_rows_and_detail_are_in_the_markup(self):
        ids = {str(paper["id"]) for paper in self.papers}
        rows = re.findall(r'<article class="paper-card paper-row(?: is-selected)?" data-id="([^"]+)"', self.page)
        self.assertGreaterEqual(len(rows), 16)
        self.assertLess(len(rows), 80)
        self.assertLessEqual(set(rows), ids)
        self.assertEqual(self.page.count("paper-row is-selected"), 1)
        self.assertIn(f'<div id="paper-detail-content" data-paper="{rows[0]}" data-catalog="', self.page)
        self.assertIn(f'aria-live="polite">{len(self.papers)} results</span>', self.page)

    def test_sections_left_for_later_reserve_their_rows(self):
        reserved = [int(count) for count in re.findall(r'data-pending-rows="(\d+)"', self.page)]
        rendered = self.page.count('<article class="paper-card')
        self.assertEqual(rendered + sum(reserved), len(self.papers))

    def test_nothing_blocks_the_first_paint(self):
        self.assertNotIn('rel="stylesheet"', self.page)
        for tag in re.findall(r"<script[^>]*src=[^>]*>", self.page):
            self.assertIn(" defer", tag)
        self.assertNotIn("<!--", self.page)
        self.assertIn(self.manifest["paper_chunks"][0]["version"], self.page)

    def test_source_page_runs_without_the_build(self):
        self.assertIn("var knownChunks = [];", self.source)
        self.assertNotIn("assets/dist/", self.source)
        self.assertNotIn("data-catalog=", self.source.split("<script>", 1)[0])

    def test_generated_scripts_parse(self):
        for path in ("sw.js", "assets/dist/app.js", "assets/dist/graph.js"):
            with self.subTest(path=path):
                subprocess.run(["node", "--check", str(REPO_ROOT / path)], check=True)


class ThumbnailTests(unittest.TestCase):
    """Preview files come only from validated arXiv identifiers."""

    def test_source_url_follows_the_browser_rule(self):
        url = fetch_thumbnails.thumbnail_source_url
        base = "https://thumbnails.assets.alphaxiv.org/"
        self.assertEqual(url({"id": "2601.00001"}), base + "2601.00001v1.png")
        self.assertEqual(url({"id": "x", "links": {"arxiv": "https://arxiv.org/abs/2601.00001v3"}}), base + "2601.00001v3.png")
        self.assertIsNone(url({"id": "universal-transformer", "links": {"arxiv": "https://example.com/2601.00001"}}))

    @unittest.skipUnless(importlib.util.find_spec("PIL"), "Pillow is only needed to store thumbnails")
    def test_a_bad_download_is_reported_and_leaves_no_file(self):
        """One dropped connection or broken image must not stop the metrics job."""
        class Response(io.BytesIO):
            def read(self, *args):
                raise http.client.IncompleteRead(b"")

        with TemporaryDirectory() as folder:
            target = Path(folder) / "a.webp"
            for response in (Response(), io.BytesIO(b"not an image")):
                with patch.object(fetch_thumbnails.urllib.request, "urlopen", return_value=response):
                    self.assertIn("a.webp", fetch_thumbnails.store_thumbnail("https://example.org/a.png", target))
            self.assertEqual(list(Path(folder).iterdir()), [])

    def test_flagged_papers_have_their_file(self):
        manifest = json.loads((REPO_ROOT / "papers.json").read_text(encoding="utf-8"))
        for chunk in manifest["paper_chunks"]:
            for paper in json.loads((REPO_ROOT / chunk["path"]).read_text(encoding="utf-8"))["papers"]:
                if paper.get("thumb"):
                    self.assertTrue((REPO_ROOT / "assets" / "thumbs" / f"{paper['id']}.webp").is_file(), paper["id"])


if __name__ == "__main__":
    unittest.main()
