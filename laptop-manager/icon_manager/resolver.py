"""Discovers an application's own icon from the source that publishes it.

No artwork ships with this project and none is hard-coded. Given a site, this
module reads what that site itself publishes — its web app manifest, its
`<link rel="icon">` / `apple-touch-icon` tags, or `/favicon.ico` — and returns
the best icon it offers. That is the same discovery a browser performs, which
is what makes the result follow the owner: when they change the artwork at
their own address, the next refresh picks the change up.

Standard library only, so the tool has no dependencies to audit.
"""

from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass
from html.parser import HTMLParser
from pathlib import Path
from typing import Callable
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen

# Honest about what it does: one request per icon, made when the owner asks.
# It does not read robots.txt, so it must not claim to.
USER_AGENT = "PersonalTV-IconResolver/1.0 (+personal dashboard; fetches a site's own icon on the owner's request)"
MAX_ICON_BYTES = 2 * 1024 * 1024
MAX_DOC_BYTES = 1 * 1024 * 1024
TIMEOUT = 15

ALLOWED_TYPES = {
    "image/png": ".png",
    "image/webp": ".webp",
    "image/svg+xml": ".svg",
    "image/jpeg": ".jpg",
    "image/x-icon": ".ico",
    "image/vnd.microsoft.icon": ".ico",
}

ICON_RELS = {"icon", "shortcut icon", "apple-touch-icon", "apple-touch-icon-precomposed", "mask-icon"}

# Preference order when a site offers several. A maskable or touch icon is a
# square app tile, which is what a TV shortcut needs; a favicon is a last resort.
REL_RANK = {
    "apple-touch-icon-precomposed": 40,
    "apple-touch-icon": 40,
    "icon": 20,
    "shortcut icon": 15,
    "mask-icon": 5,
}


class ResolveError(RuntimeError):
    pass


@dataclass(frozen=True)
class Candidate:
    url: str
    rank: int
    size: int
    origin: str  # "manifest" | "link" | "favicon"


@dataclass(frozen=True)
class FetchedIcon:
    url: str
    data: bytes
    content_type: str
    suffix: str
    sha256: str

    @property
    def size(self) -> int:
        return len(self.data)


Opener = Callable[[str], tuple[bytes, str]]


def _default_opener(url: str) -> tuple[bytes, str]:
    req = Request(url, headers={"User-Agent": USER_AGENT, "Accept": "*/*"})
    # Reads at most one byte past the icon limit, so fetch_icon can refuse an
    # oversized file; a page is only ever parsed up to MAX_DOC_BYTES.
    with urlopen(req, timeout=TIMEOUT) as res:  # noqa: S310 - caller-supplied URL by design
        data = res.read(MAX_ICON_BYTES + 1)
        ctype = (res.headers.get("Content-Type") or "").split(";")[0].strip().lower()
    return data, ctype


class _LinkParser(HTMLParser):
    """Collects <link> icons and the manifest href from a page head."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.links: list[tuple[str, str, str]] = []  # (rel, href, sizes)
        self.manifest: str | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag != "link":
            return
        a = {k.lower(): (v or "") for k, v in attrs}
        rel = a.get("rel", "").strip().lower()
        href = a.get("href", "").strip()
        if not href:
            return
        if rel == "manifest" and self.manifest is None:
            self.manifest = href
        elif rel in ICON_RELS:
            self.links.append((rel, href, a.get("sizes", "")))


def _largest(sizes: str) -> int:
    """'48x48 96x96' -> 96. 'any' sorts above fixed sizes (vector)."""
    if not sizes:
        return 0
    if "any" in sizes.lower():
        return 10_000
    best = 0
    for match in re.finditer(r"(\d+)\s*[x×]\s*(\d+)", sizes, re.IGNORECASE):
        best = max(best, int(match.group(1)))
    return best


def _manifest_rank(purpose: str) -> int:
    """The app's ordinary logo first, exactly as it publishes it.

    "maskable" icons are made to be cropped by a launcher (extra padding,
    full-bleed background) and "monochrome" ones are single-colour, so both
    are only used when a site offers nothing else in its manifest.
    """
    words = set(purpose.lower().split())
    if not words or "any" in words:
        return 80
    if "maskable" in words:
        return 60
    return 30  # monochrome or unknown


def normalise_site(site: str) -> str:
    """'netflix.com' -> 'https://netflix.com/'. An explicit scheme is kept."""
    site = site.strip()
    if not site:
        raise ResolveError("No site given.")
    if "://" not in site:
        site = "https://" + site
    parsed = urlparse(site)
    if parsed.scheme not in {"http", "https"}:
        raise ResolveError(f"Unsupported scheme: {parsed.scheme}")
    if not parsed.netloc:
        raise ResolveError(f"Could not read a host from {site!r}")
    return f"{parsed.scheme}://{parsed.netloc}{parsed.path or '/'}"


def discover_candidates(site: str, opener: Opener = _default_opener) -> list[Candidate]:
    """Every icon the site publishes about itself, best first."""
    base = normalise_site(site)
    candidates: list[Candidate] = []

    try:
        body, _ctype = opener(base)
    except Exception as exc:  # network, TLS, HTTP - all the same to the caller
        raise ResolveError(f"Could not read {base}: {exc}") from exc

    parser = _LinkParser()
    try:
        # Icon and manifest links live in <head>, at the top of the page. Big
        # home pages (Netflix, Prime Video, Play) run past a megabyte, so only
        # the start is parsed rather than refusing the page.
        parser.feed(body[:MAX_DOC_BYTES].decode("utf-8", errors="replace"))
    except Exception:
        pass

    # A web app manifest is the most deliberate statement a site makes about
    # its own icon, so it outranks the tag soup in the head.
    if parser.manifest:
        manifest_url = urljoin(base, parser.manifest)
        try:
            raw, _ = opener(manifest_url)
            data = json.loads(raw.decode("utf-8", errors="replace"))
            for entry in data.get("icons", []) or []:
                src = entry.get("src")
                if not isinstance(src, str) or not src:
                    continue
                rank = _manifest_rank(str(entry.get("purpose", "")))
                candidates.append(
                    Candidate(urljoin(manifest_url, src), rank, _largest(str(entry.get("sizes", ""))), "manifest")
                )
        except Exception:
            # A missing or broken manifest is not fatal; the tags may still work.
            pass

    for rel, href, sizes in parser.links:
        candidates.append(Candidate(urljoin(base, href), REL_RANK.get(rel, 10), _largest(sizes), "link"))

    candidates.append(Candidate(urljoin(base, "/favicon.ico"), 1, 0, "favicon"))

    # De-duplicate by URL, keeping the best-ranked occurrence.
    best: dict[str, Candidate] = {}
    for c in candidates:
        current = best.get(c.url)
        if current is None or (c.rank, c.size) > (current.rank, current.size):
            best[c.url] = c
    return sorted(best.values(), key=lambda c: (c.rank, c.size), reverse=True)


def fetch_icon(url: str, opener: Opener = _default_opener) -> FetchedIcon:
    data, ctype = opener(url)
    if ctype not in ALLOWED_TYPES:
        # Some servers mislabel; fall back to the extension when it is plain.
        suffix = Path(urlparse(url).path).suffix.lower()
        matched = next((s for s in ALLOWED_TYPES.values() if s == suffix), None)
        if matched is None:
            raise ResolveError(f"{url}: served as {ctype or 'an unknown type'}, which is not a usable icon format")
        ctype = next(k for k, v in ALLOWED_TYPES.items() if v == matched)
    if len(data) > MAX_ICON_BYTES:
        raise ResolveError(f"{url}: {len(data) / 1024:.0f} KB exceeds the {MAX_ICON_BYTES // 1024} KB limit")
    if not data:
        raise ResolveError(f"{url}: empty response")
    return FetchedIcon(
        url=url,
        data=data,
        content_type=ctype,
        suffix=ALLOWED_TYPES[ctype],
        sha256=hashlib.sha256(data).hexdigest(),
    )


def resolve(site: str, opener: Opener = _default_opener) -> FetchedIcon:
    """Best icon the site publishes, downloaded. Tries candidates in order."""
    problems: list[str] = []
    for candidate in discover_candidates(site, opener):
        try:
            return fetch_icon(candidate.url, opener)
        except Exception as exc:
            problems.append(f"{candidate.url}: {exc}")
    raise ResolveError(
        "No usable icon was published at that address.\n  " + "\n  ".join(problems[:5])
    )
