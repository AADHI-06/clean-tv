"""Laptop-side wallpaper library.

The library is a plain folder tree, one directory per collection:

    wallpapers/
      nature/
      space/
      ...

Images are validated by magic bytes rather than by extension, so a renamed
file cannot slip through and fail later on the television.
"""

from __future__ import annotations

import shutil
from dataclasses import dataclass, field
from pathlib import Path

IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp", ".avif"}
MAX_IMAGE_BYTES = 25 * 1024 * 1024
DEFAULT_COLLECTIONS = ("nature", "space", "architecture", "abstract", "personal")

_MAGIC: tuple[tuple[bytes, str], ...] = (
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"\x89PNG\r\n\x1a\n", "image/png"),
)


@dataclass(frozen=True)
class WallpaperEntry:
    path: Path
    collection: str
    size: int
    mime: str


@dataclass
class LibraryReport:
    entries: list[WallpaperEntry] = field(default_factory=list)
    skipped: list[str] = field(default_factory=list)

    @property
    def total_bytes(self) -> int:
        return sum(e.size for e in self.entries)

    def by_collection(self) -> dict[str, int]:
        counts: dict[str, int] = {}
        for e in self.entries:
            counts[e.collection] = counts.get(e.collection, 0) + 1
        return counts


def sniff(path: Path) -> str | None:
    """Returns a mime type from the file's first bytes, or None."""
    try:
        with path.open("rb") as fh:
            head = fh.read(32)
    except OSError:
        return None
    for magic, mime in _MAGIC:
        if head.startswith(magic):
            return mime
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "image/webp"
    if head[4:8] == b"ftyp" and b"avif" in head[8:24]:
        return "image/avif"
    return None


def scan_library(root: Path) -> LibraryReport:
    root = Path(root)
    report = LibraryReport()
    if not root.is_dir():
        report.skipped.append(f"{root}: library folder does not exist")
        return report
    for collection_dir in sorted(p for p in root.iterdir() if p.is_dir()):
        for path in sorted(p for p in collection_dir.iterdir() if p.is_file()):
            if path.suffix.lower() not in IMAGE_SUFFIXES:
                report.skipped.append(f"{path.name}: unsupported extension")
                continue
            size = path.stat().st_size
            if size > MAX_IMAGE_BYTES:
                report.skipped.append(f"{path.name}: {size / 1048576:.1f} MB exceeds the {MAX_IMAGE_BYTES // 1048576} MB limit")
                continue
            mime = sniff(path)
            if mime is None:
                report.skipped.append(f"{path.name}: not a recognisable image")
                continue
            report.entries.append(WallpaperEntry(path, collection_dir.name, size, mime))
    return report


def ensure_collections(root: Path) -> list[Path]:
    root = Path(root)
    made = []
    for name in DEFAULT_COLLECTIONS:
        d = root / name
        if not d.exists():
            d.mkdir(parents=True)
            made.append(d)
    return made


def is_valid_collection_name(name: str) -> bool:
    """A collection is one folder directly inside the library.

    Anything that would resolve elsewhere (``..``, a path separator, a drive)
    or that the library scan ignores (a hidden name) is rejected, so an import
    can neither write outside the library nor land where it is never found.
    """
    return (
        bool(name)
        and name.strip() == name
        and name not in {".", ".."}
        and not name.startswith(".")
        and not any(ch in name for ch in '/\\:*?"<>|')
    )


def import_images(sources: list[Path], root: Path, collection: str, *, overwrite: bool = False) -> LibraryReport:
    """Copies images into a collection. Existing names are kept unless
    ``overwrite`` is set; a clash is reported, not silently resolved."""
    if not is_valid_collection_name(collection):
        raise ValueError(
            f"{collection!r} is not a usable collection name: use a single folder name "
            "without slashes, '..' or a leading dot."
        )
    root = Path(root)
    target = root / collection
    target.mkdir(parents=True, exist_ok=True)
    report = LibraryReport()
    for src in sources:
        src = Path(src)
        if not src.is_file():
            report.skipped.append(f"{src}: not a file")
            continue
        if src.suffix.lower() not in IMAGE_SUFFIXES:
            report.skipped.append(f"{src.name}: unsupported extension")
            continue
        size = src.stat().st_size
        if size > MAX_IMAGE_BYTES:
            report.skipped.append(f"{src.name}: {size / 1048576:.1f} MB exceeds the limit")
            continue
        mime = sniff(src)
        if mime is None:
            report.skipped.append(f"{src.name}: not a recognisable image")
            continue
        dest = target / src.name
        if dest.exists() and not overwrite:
            report.skipped.append(f"{src.name}: already in '{collection}' (use --overwrite to replace)")
            continue
        shutil.copy2(src, dest)
        report.entries.append(WallpaperEntry(dest, collection, size, mime))
    return report


def export_library(root: Path, destination: Path, *, overwrite: bool = False) -> Path:
    """Copies the whole library to a folder, preserving collections."""
    root = Path(root)
    destination = Path(destination)
    if destination.exists() and any(destination.iterdir()) and not overwrite:
        raise FileExistsError(f"{destination} is not empty. Pass --overwrite to write into it.")
    report = scan_library(root)
    for entry in report.entries:
        out_dir = destination / entry.collection
        out_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(entry.path, out_dir / entry.path.name)
    return destination


MANIFEST_NAME = "manifest.json"


def publish_library(root: Path, target: Path, *, overwrite: bool = False) -> dict:
    """Copies the library into a folder the dashboard can fetch, and writes a
    manifest beside it.

    This is how a library curated on a laptop reaches the television: the
    dashboard reads the manifest and pulls each image into its own storage,
    instead of someone adding files one at a time with a remote control.

    Images already in the target are replaced only with ``overwrite``; files
    in the target that are no longer in the library are listed, never deleted
    on their own.
    """
    import json
    from datetime import datetime

    root = Path(root)
    target = Path(target)
    report = scan_library(root)

    existing = {p for p in target.rglob("*") if p.is_file() and p.name != MANIFEST_NAME} if target.is_dir() else set()
    planned: dict[Path, Path] = {}
    for entry in report.entries:
        planned[target / entry.collection / entry.path.name] = entry.path

    clashes = [p for p in planned if p in existing]
    if clashes and not overwrite:
        raise FileExistsError(
            f"{len(clashes)} file(s) are already published and would be replaced. "
            "Nothing was written. Pass --overwrite to proceed."
        )

    target.mkdir(parents=True, exist_ok=True)
    for dest, src in planned.items():
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dest)

    manifest = {
        "kind": "personal-tv-wallpaper-manifest",
        "manifestVersion": 1,
        "generatedAt": datetime.now().astimezone().isoformat(timespec="seconds"),
        "collections": sorted({e.collection for e in report.entries}),
        "items": [
            {"file": e.path.name, "collection": e.collection, "size": e.size}
            for e in report.entries
        ],
    }
    (target / MANIFEST_NAME).write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    stale = sorted(str(p) for p in existing - set(planned))
    return {
        "published": len(planned),
        "bytes": report.total_bytes,
        "skipped": report.skipped,
        "stale": stale,
        "manifest": target / MANIFEST_NAME,
    }
