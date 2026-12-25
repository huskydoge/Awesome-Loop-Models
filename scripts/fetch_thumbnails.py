#!/usr/bin/env python3
"""Store a small first-page thumbnail for every arXiv paper in assets/thumbs/.

The list shows page previews at 48x62 CSS pixels. alphaXiv serves them as 816x1056
PNGs of about 50 KB; a 144-pixel WebP is about 2 KB and still sharp on 3x screens.
``scripts/build.py`` marks papers whose file exists, and the browser falls back to
alphaXiv for the rest, so a failed download never breaks the site.

Usage: python3 scripts/fetch_thumbnails.py   (needs Pillow; only missing files are fetched)
"""

from __future__ import annotations

import io
import re
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts import build  # noqa: E402

THUMB_SIZE = (144, 186)
THUMB_QUALITIES = (50, 35, 20)
THUMB_MAX_BYTES = 8_000  # Matches the limit in scripts/check_asset_budgets.py.
DOWNLOAD_MAX_BYTES = 5_000_000
ARXIV_LINK_RE = re.compile(
    r"^https?://(?:www\.)?(?:arxiv\.org/(?:abs|pdf)|alphaxiv\.org/abs)/(\d{4}\.\d{4,5})(v[1-9]\d*)?(?:\.pdf)?/?(?:[?#].*)?$"
)
ARXIV_ID_RE = re.compile(r"^(\d{4}\.\d{4,5})(v[1-9]\d*)?$")


def thumbnail_source_url(paper: dict) -> str | None:
    """Return the alphaXiv preview URL; mirrors getReadingDeskThumbnailUrl() in assets/reading-desk.js."""
    links = paper.get("links") or {}
    match = ARXIV_LINK_RE.match(str(links.get("arxiv") or links.get("alphaxiv") or "")) or ARXIV_ID_RE.match(
        str(paper.get("arxiv_id") or paper.get("id") or "")
    )
    if not match:
        return None
    return f"https://thumbnails.assets.alphaxiv.org/{match.group(1)}{match.group(2) or 'v1'}.png"


def store_thumbnail(url: str, target: Path) -> str | None:
    """Download one preview and write it as WebP; return an error message, or None on success."""
    from PIL import Image

    try:
        request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; catalog-thumbnails)"})
        with urllib.request.urlopen(request, timeout=30) as response:
            raw = response.read(DOWNLOAD_MAX_BYTES + 1)
        if len(raw) > DOWNLOAD_MAX_BYTES:
            raise ValueError("preview is unexpectedly large")
        with Image.open(io.BytesIO(raw)) as image:
            page = image.convert("RGB").resize(THUMB_SIZE, Image.LANCZOS)
        for quality in THUMB_QUALITIES:
            encoded = io.BytesIO()
            page.save(encoded, "WEBP", quality=quality, method=6)
            if encoded.tell() <= THUMB_MAX_BYTES:
                break
        else:
            raise ValueError("preview does not fit the size budget")
        temporary = target.with_suffix(".tmp")
        temporary.write_bytes(encoded.getvalue())
        temporary.replace(target)
    except Exception as error:  # noqa: BLE001 - one bad preview of any kind must not stop the metrics job.
        return f"{target.name}: {type(error).__name__}: {error}"
    return None


def main() -> int:
    build.THUMBS_DIR.mkdir(parents=True, exist_ok=True)
    jobs = []
    for paper in build.load_papers():
        url = thumbnail_source_url(paper)
        target = build.THUMBS_DIR / f"{paper['id']}.webp"
        if url and not target.exists():
            jobs.append((url, target))
    with ThreadPoolExecutor(max_workers=8) as pool:
        errors = [error for error in pool.map(lambda job: store_thumbnail(*job), jobs) if error]
    print(f"✓ thumbnails — {len(jobs) - len(errors)} added, {len(errors)} unavailable")
    for error in errors:
        print(f"    {error}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
