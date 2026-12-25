#!/usr/bin/env python3
"""Enforce deterministic byte and schema budgets for generated site assets."""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import re
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Sequence, TextIO


REPO_ROOT = Path(__file__).resolve().parents[1]
PAPERS_GZIP_BYTES_LIMIT = 60_000
PAPER_CHUNK_GZIP_BYTES_LIMIT = 60_000
PAPER_CHUNK_ENTRIES_LIMIT = 100
PAPER_CHUNK_PATH_RE = re.compile(r"^catalog/papers-\d{3}\.json$")
PAPERS_BRIEFINGS_LIMIT = 1
BRIEFING_CONTENT_FIELDS_LIMIT = 0
BRIEFING_LATEST_GZIP_BYTES_LIMIT = 60_000
BRIEFING_LATEST_PATH = "briefing-latest.json"
BRIEFING_LATEST_STRING_FIELDS = ("date", "title", "status", "summary", "source_path", "body_markdown")
BRIEFING_LATEST_LIST_FIELDS = ("highlights", "candidates")
BRIEFING_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
SUBMISSION_META_BYTES_LIMIT = 32_000
FAVICON_BYTES_LIMIT = 10_000
# The served page with its styles and first rows, and the scripts it loads: what a first visit downloads.
SITE_PAGE_GZIP_BYTES_LIMIT = 50_000
SITE_SCRIPT_GZIP_BYTES_LIMIT = 48_000
THUMBNAIL_BYTES_LIMIT = 8_000
SITE_FILES = ("assets/dist/app.js", "assets/dist/graph.js", "assets/dist/graph.css")


@dataclass(frozen=True)
class Measurement:
    """Represent one measured asset value and its upper bound."""

    name: str
    measured: int | None
    limit: int
    unit: str

    @property
    def exceeded(self) -> bool:
        """Return whether the available measurement exceeds its budget."""
        return self.measured is not None and self.measured > self.limit


@dataclass(frozen=True)
class AssetBudgetReport:
    """Collect all budget measurements and validation violations."""

    measurements: tuple[Measurement, ...]
    violations: tuple[str, ...]

    @property
    def ok(self) -> bool:
        """Return whether every asset and schema contract is satisfied."""
        return not self.violations


def read_required_file(path: Path, label: str, violations: list[str]) -> bytes | None:
    """Read a required file while recording a clear filesystem violation."""
    try:
        return path.read_bytes()
    except FileNotFoundError:
        violations.append(f"{label}: missing required file")
    except OSError as error:
        violations.append(f"{label}: could not be read: {error}")
    return None


def parse_json_object(raw: bytes, label: str, violations: list[str]) -> dict | None:
    """Parse a required JSON object and record syntax or top-level schema failures."""
    try:
        payload = json.loads(raw)
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        violations.append(f"{label}: invalid JSON: {error}")
        return None
    if not isinstance(payload, dict):
        violations.append(f"{label}: top-level JSON value must be an object")
        return None
    return payload


def add_measurement(
    measurements: list[Measurement],
    violations: list[str],
    name: str,
    measured: int | None,
    limit: int,
    unit: str,
    failure_detail: str | None = None,
) -> None:
    """Record a measurement and append its violation without stopping later checks."""
    item = Measurement(name=name, measured=measured, limit=limit, unit=unit)
    measurements.append(item)
    if item.exceeded:
        detail = f"; {failure_detail}" if failure_detail else ""
        violations.append(f"{name}: measured={measured} {unit}, limit={limit} {unit}{detail}")


def count_nested_key(value: object, key: str) -> int:
    """Count occurrences of ``key`` recursively through JSON objects and arrays."""
    if isinstance(value, dict):
        return int(key in value) + sum(count_nested_key(item, key) for item in value.values())
    if isinstance(value, list):
        return sum(count_nested_key(item, key) for item in value)
    return 0


SURVEY_TAXONOMY_LISTS = {
    "parts": ("id", "title"),
    "chapters": ("number", "part", "title"),
    "sections": ("id", "number", "chapter", "title"),
}
SURVEY_AXES = ("loop_topology", "sharing", "depth_control", "claims", "comparison")
SUBMISSION_INVENTORIES = ("survey_section",) + SURVEY_AXES


def validate_survey_taxonomy(taxonomy: object, label: str, violations: list[str]) -> None:
    """Validate the taxonomy parts, chapters, sections and design axes the browser pickers read."""
    if not isinstance(taxonomy, dict):
        violations.append(f"{label} must be an object")
        return
    for list_name, string_fields in SURVEY_TAXONOMY_LISTS.items():
        rows = taxonomy.get(list_name)
        list_label = f"{label}.{list_name}"
        if not isinstance(rows, list) or not rows:
            violations.append(f"{list_label} must be a non-empty array")
            continue
        for index, row in enumerate(rows):
            if not isinstance(row, dict):
                violations.append(f"{list_label}[{index}] must be an object")
                continue
            for field in string_fields:
                if not isinstance(row.get(field), str) or not row.get(field):
                    violations.append(f"{list_label}[{index}].{field} must be a non-empty string")
    axes = taxonomy.get("axes")
    if not isinstance(axes, dict):
        violations.append(f"{label}.axes must be an object")
        return
    for axis in SURVEY_AXES:
        entry = axes.get(axis)
        axis_label = f"{label}.axes.{axis}"
        if not isinstance(entry, dict):
            violations.append(f"{axis_label} must be an object")
            continue
        if not isinstance(entry.get("label"), str):
            violations.append(f"{axis_label}.label must be a string")
        values = entry.get("values")
        if not isinstance(values, list) or not values or not all(isinstance(value, str) for value in values):
            violations.append(f"{axis_label}.values must be a non-empty array of strings")


def validate_papers_schema(payload: dict, violations: list[str]) -> tuple[int | None, int | None]:
    """Validate the browser catalog schema and return its briefing measurements."""
    if not isinstance(payload.get("meta"), dict):
        violations.append("papers.json.meta must be an object")
    validate_survey_taxonomy(payload.get("survey_taxonomy"), "papers.json.survey_taxonomy", violations)

    for field in ("paper_chunks", "blogs"):
        if not isinstance(payload.get(field), list):
            violations.append(f"papers.json.{field} must be an array")

    briefings = payload.get("briefings")
    if not isinstance(briefings, list):
        violations.append("papers.json.briefings must be an array")
        return None, None

    content_fields = sum(count_nested_key(briefing, "content") for briefing in briefings)
    string_fields = ("date", "title", "status", "summary", "source_path")
    for index, briefing in enumerate(briefings):
        label = f"papers.json.briefings[{index}]"
        if not isinstance(briefing, dict):
            violations.append(f"{label} must be an object")
            continue
        for field in string_fields:
            if not isinstance(briefing.get(field), str):
                violations.append(f"{label}.{field} must be a string")

        highlights = briefing.get("highlights")
        if not isinstance(highlights, list):
            violations.append(f"{label}.highlights must be an array")
        else:
            for highlight_index, highlight in enumerate(highlights):
                if not isinstance(highlight, str):
                    violations.append(f"{label}.highlights[{highlight_index}] must be a string")

        candidates = briefing.get("candidates")
        if not isinstance(candidates, list):
            violations.append(f"{label}.candidates must be an array")
        else:
            for candidate_index, candidate in enumerate(candidates):
                if not isinstance(candidate, dict):
                    violations.append(f"{label}.candidates[{candidate_index}] must be an object")
    return len(briefings), content_fields


def validate_submission_schema(payload: dict, violations: list[str]) -> None:
    """Validate the paths, taxonomy and value inventories used by the submission page."""
    existing_paths = payload.get("existing_paths")
    if not isinstance(existing_paths, list):
        violations.append("submission-meta.json.existing_paths must be an array")
    else:
        for index, path in enumerate(existing_paths):
            if not isinstance(path, str):
                violations.append(f"submission-meta.json.existing_paths[{index}] must be a string")

    validate_survey_taxonomy(payload.get("survey_taxonomy"), "submission-meta.json.survey_taxonomy", violations)

    inventories = payload.get("inventories")
    if not isinstance(inventories, dict):
        violations.append("submission-meta.json.inventories must be an object")
        return

    for inventory_name in SUBMISSION_INVENTORIES:
        inventory = inventories.get(inventory_name)
        label = f"submission-meta.json.inventories.{inventory_name}"
        if not isinstance(inventory, list):
            violations.append(f"{label} must be an array")
            continue
        for index, row in enumerate(inventory):
            row_label = f"{label}[{index}]"
            if not isinstance(row, dict):
                violations.append(f"{row_label} must be an object")
                continue
            if not isinstance(row.get("label"), str):
                violations.append(f"{row_label}.label must be a string")
            count = row.get("count")
            if type(count) is not int or count < 0:
                violations.append(f"{row_label}.count must be a non-negative integer")


def validate_latest_briefing(
    raw: bytes, papers_payload: dict | None, violations: list[str]
) -> None:
    """Validate briefing-latest.json against its reading-page schema and the papers.json manifest.

    A briefing page carries every string and list field. When the catalog has no
    briefing, ``date``, ``title``, ``status`` and ``source_path`` are null and the
    text and lists are empty. The page date must match ``papers.json.briefings[0]``
    and ``papers.json.meta.latest_briefing_version`` must match the file's content hash.
    """
    label = BRIEFING_LATEST_PATH
    page = parse_json_object(raw, label, violations)
    if page is None:
        return
    for field in (*BRIEFING_LATEST_STRING_FIELDS, *BRIEFING_LATEST_LIST_FIELDS):
        if field not in page:
            violations.append(f"{label}.{field} is required")

    if page.get("date") is None:
        for field in ("title", "status", "source_path"):
            if page.get(field) is not None:
                violations.append(f"{label}.{field} must be null when date is null")
        for field in ("summary", "body_markdown"):
            if page.get(field) not in ("", None):
                violations.append(f"{label}.{field} must be empty when date is null")
        for field in BRIEFING_LATEST_LIST_FIELDS:
            if page.get(field) not in ([], None):
                violations.append(f"{label}.{field} must be empty when date is null")
    else:
        for field in BRIEFING_LATEST_STRING_FIELDS:
            if field in page and not isinstance(page[field], str):
                violations.append(f"{label}.{field} must be a string")
        if isinstance(page.get("date"), str) and not BRIEFING_DATE_RE.fullmatch(page["date"]):
            violations.append(f"{label}.date must use YYYY-MM-DD")
        highlights = page.get("highlights")
        if "highlights" in page and not isinstance(highlights, list):
            violations.append(f"{label}.highlights must be an array")
        elif isinstance(highlights, list):
            for index, highlight in enumerate(highlights):
                if not isinstance(highlight, str):
                    violations.append(f"{label}.highlights[{index}] must be a string")
        candidates = page.get("candidates")
        if "candidates" in page and not isinstance(candidates, list):
            violations.append(f"{label}.candidates must be an array")
        elif isinstance(candidates, list):
            for index, candidate in enumerate(candidates):
                if not isinstance(candidate, dict):
                    violations.append(f"{label}.candidates[{index}] must be an object")

    if papers_payload is None:
        return
    briefings = papers_payload.get("briefings")
    if isinstance(briefings, list):
        manifest_date = briefings[0].get("date") if briefings and isinstance(briefings[0], dict) else None
        if page.get("date") != manifest_date:
            violations.append(
                f"{label}.date {page.get('date')!r} does not match papers.json.briefings[0].date {manifest_date!r}"
            )
    meta = papers_payload.get("meta")
    if isinstance(meta, dict) and meta.get("latest_briefing_version") != hashlib.sha256(raw).hexdigest()[:12]:
        violations.append(f"{label}: content does not match papers.json.meta.latest_briefing_version")


def check_paper_chunks(root: Path, payload: dict, violations: list[str]) -> tuple[int, int]:
    """Validate every manifest-listed paper chunk and return the largest gzip size and entry count.

    Each chunk must exist at a ``catalog/papers-NNN.json`` path, hold a ``papers`` array whose
    length matches the manifest ``count``, and match the manifest ``version`` hash. Chunk files
    that the manifest does not list are reported as stale.
    """
    rows = payload.get("paper_chunks")
    if not isinstance(rows, list):
        return 0, 0
    largest_gzip = 0
    largest_entries = 0
    listed: set[str] = set()
    for index, row in enumerate(rows):
        label = f"papers.json.paper_chunks[{index}]"
        if not isinstance(row, dict):
            violations.append(f"{label} must be an object")
            continue
        path = row.get("path")
        if not isinstance(path, str) or not PAPER_CHUNK_PATH_RE.fullmatch(path):
            violations.append(f"{label}.path must match catalog/papers-NNN.json")
            continue
        if path in listed:
            violations.append(f"{label}.path is listed more than once: {path}")
            continue
        listed.add(path)
        raw = read_required_file(root / path, path, violations)
        if raw is None:
            continue
        largest_gzip = max(largest_gzip, len(gzip.compress(raw, mtime=0)))
        if row.get("version") != hashlib.sha256(raw).hexdigest()[:12]:
            violations.append(f"{path}: content does not match {label}.version")
        chunk = parse_json_object(raw, path, violations)
        if chunk is None:
            continue
        papers = chunk.get("papers")
        if not isinstance(papers, list):
            violations.append(f"{path}.papers must be an array")
            continue
        largest_entries = max(largest_entries, len(papers))
        if row.get("count") != len(papers):
            violations.append(f"{path}: holds {len(papers)} papers but {label}.count is {row.get('count')!r}")

    chunk_dir = root / "catalog"
    if chunk_dir.is_dir():
        for stale in sorted(chunk_dir.glob("papers-*.json")):
            if f"catalog/{stale.name}" not in listed:
                violations.append(f"catalog/{stale.name}: not listed in papers.json.paper_chunks")
    return largest_gzip, largest_entries


def check_site_sources(root: Path, violations: list[str]) -> None:
    """Report a page source that changed without the compiled files, or a served page edited by hand."""
    try:
        stamp = json.loads((root / "assets/dist/build.json").read_text(encoding="utf-8"))
        # Text mode reads CRLF as \n, as scripts/build_site.mjs does.
        joined = "\0".join((root / name).read_text(encoding="utf-8") for name in stamp["files"])
        page = (root / "index.html").read_text(encoding="utf-8")
        style = (root / "assets/dist/site.css").read_text(encoding="utf-8").strip()
    except (OSError, ValueError, KeyError, TypeError) as error:
        violations.append(f"assets/dist: cannot be compared with its sources ({error}); run scripts/build.py")
        return
    if hashlib.sha256(joined.encode("utf-8")).hexdigest()[:12] != stamp.get("sources"):
        violations.append("assets/dist: built from other sources; run scripts/build.py and commit its output")
    if f"<style>{style}</style>" not in page:
        violations.append("index.html: does not carry the compiled styles; edit web/index.html and run scripts/build.py")


def check_site(root: Path, papers_payload: dict | None, violations: list[str]) -> tuple[int | None, int | None]:
    """Return the gzip sizes of the served page and its main script, and report a page that is out of date.

    ``index.html`` names every compiled file by content hash and carries rows rendered from one
    catalog build. If either no longer matches, ``scripts/build.py`` was not run after the change.
    """
    page_raw = read_required_file(root / "index.html", "index.html", violations)
    worker_raw = read_required_file(root / "sw.js", "sw.js", violations)
    page = page_raw.decode("utf-8", "replace") if page_raw is not None else ""
    worker = worker_raw.decode("utf-8", "replace") if worker_raw is not None else ""
    script_gzip: int | None = None
    for path in SITE_FILES:
        raw = read_required_file(root / path, path, violations)
        if raw is None:
            continue
        if path.endswith("app.js"):
            script_gzip = len(gzip.compress(raw, mtime=0))
        reference = f"{path}?v={hashlib.sha256(raw).hexdigest()[:12]}"
        for label, text in (("index.html", page), ("sw.js", worker)):
            if text and reference not in text:
                violations.append(f"{label}: does not reference the current {path}; run scripts/build.py")
    check_site_sources(root, violations)
    rows = papers_payload.get("paper_chunks") if papers_payload else None
    if page and isinstance(rows, list):
        catalog_key = "-".join(str(row.get("version")) for row in rows if isinstance(row, dict))
        if f'data-catalog="{catalog_key}"' not in page:
            violations.append("index.html: its first rows come from another catalog build; run scripts/build.py")
    return (len(gzip.compress(page_raw, mtime=0)) if page_raw is not None else None), script_gzip


def check_asset_budgets(root: Path) -> AssetBudgetReport:
    """Measure every required asset under ``root`` and aggregate all violations."""
    root = Path(root)
    measurements: list[Measurement] = []
    violations: list[str] = []

    papers_raw = read_required_file(root / "papers.json", "papers.json", violations)
    add_measurement(
        measurements,
        violations,
        "papers.json deterministic gzip bytes",
        len(gzip.compress(papers_raw, mtime=0)) if papers_raw is not None else None,
        PAPERS_GZIP_BYTES_LIMIT,
        "bytes",
    )

    briefing_count: int | None = None
    content_fields: int | None = None
    chunk_gzip_bytes: int | None = None
    chunk_entries: int | None = None
    papers_payload: dict | None = None
    if papers_raw is not None:
        papers_payload = parse_json_object(papers_raw, "papers.json", violations)
        if papers_payload is not None:
            briefing_count, content_fields = validate_papers_schema(papers_payload, violations)
            chunk_gzip_bytes, chunk_entries = check_paper_chunks(root, papers_payload, violations)
    add_measurement(
        measurements,
        violations,
        "largest paper chunk deterministic gzip bytes",
        chunk_gzip_bytes,
        PAPER_CHUNK_GZIP_BYTES_LIMIT,
        "bytes",
    )
    add_measurement(
        measurements,
        violations,
        "largest paper chunk entries",
        chunk_entries,
        PAPER_CHUNK_ENTRIES_LIMIT,
        "items",
    )
    add_measurement(
        measurements,
        violations,
        "papers.json briefing count",
        briefing_count,
        PAPERS_BRIEFINGS_LIMIT,
        "items",
    )
    add_measurement(
        measurements,
        violations,
        "papers.json briefing content fields",
        content_fields,
        BRIEFING_CONTENT_FIELDS_LIMIT,
        "fields",
        "browser briefings must not contain a 'content' field",
    )

    briefing_raw = read_required_file(root / BRIEFING_LATEST_PATH, BRIEFING_LATEST_PATH, violations)
    add_measurement(
        measurements,
        violations,
        "briefing-latest.json deterministic gzip bytes",
        len(gzip.compress(briefing_raw, mtime=0)) if briefing_raw is not None else None,
        BRIEFING_LATEST_GZIP_BYTES_LIMIT,
        "bytes",
    )
    if briefing_raw is not None:
        validate_latest_briefing(briefing_raw, papers_payload, violations)

    submission_raw = read_required_file(
        root / "submission-meta.json", "submission-meta.json", violations
    )
    add_measurement(
        measurements,
        violations,
        "submission-meta.json raw bytes",
        len(submission_raw) if submission_raw is not None else None,
        SUBMISSION_META_BYTES_LIMIT,
        "bytes",
    )
    if submission_raw is not None:
        submission_payload = parse_json_object(
            submission_raw, "submission-meta.json", violations
        )
        if submission_payload is not None:
            validate_submission_schema(submission_payload, violations)

    favicon_raw = read_required_file(
        root / "assets" / "favicon.png", "assets/favicon.png", violations
    )
    add_measurement(
        measurements,
        violations,
        "assets/favicon.png raw bytes",
        len(favicon_raw) if favicon_raw is not None else None,
        FAVICON_BYTES_LIMIT,
        "bytes",
    )

    page_gzip, script_gzip = check_site(root, papers_payload, violations)
    add_measurement(
        measurements, violations, "index.html deterministic gzip bytes", page_gzip, SITE_PAGE_GZIP_BYTES_LIMIT, "bytes"
    )
    add_measurement(
        measurements, violations, "assets/dist/app.js deterministic gzip bytes", script_gzip, SITE_SCRIPT_GZIP_BYTES_LIMIT, "bytes"
    )
    add_measurement(
        measurements,
        violations,
        "largest thumbnail raw bytes",
        max((path.stat().st_size for path in (root / "assets" / "thumbs").glob("*.webp")), default=0),
        THUMBNAIL_BYTES_LIMIT,
        "bytes",
    )

    return AssetBudgetReport(tuple(measurements), tuple(violations))


def render_report(report: AssetBudgetReport, stream: TextIO | None = None) -> None:
    """Print every measured/limit pair followed by all validation violations."""
    output = stream if stream is not None else sys.stdout
    print("Static asset budget report:", file=output)
    for item in report.measurements:
        measured = "unavailable" if item.measured is None else str(item.measured)
        status = "ERROR" if item.measured is None else ("FAIL" if item.exceeded else "PASS")
        print(
            f"- {item.name}: measured={measured} {item.unit}, "
            f"limit={item.limit} {item.unit} [{status}]",
            file=output,
        )
    if report.violations:
        print("Violations:", file=output)
        for violation in report.violations:
            print(f"- {violation}", file=output)
    print(f"Asset budgets: {'PASS' if report.ok else 'FAIL'}", file=output)


def parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    """Parse command-line options for the repository root to inspect."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--root",
        type=Path,
        default=REPO_ROOT,
        help="repository root containing generated site assets (default: current checkout)",
    )
    parser.add_argument(
        "--site-sources-only",
        action="store_true",
        help="only check that the committed site was compiled from the committed page sources",
    )
    return parser.parse_args(argv)


def main(argv: Sequence[str] | None = None) -> int:
    """Run the checker, print its complete report, and return a shell exit code."""
    args = parse_args(argv)
    if args.site_sources_only:
        violations: list[str] = []
        check_site_sources(args.root, violations)
        print("\n".join(violations) or "Site sources: PASS")
        return 1 if violations else 0
    report = check_asset_budgets(args.root)
    render_report(report)
    return 0 if report.ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
