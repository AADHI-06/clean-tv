"""App icon staging.

No brand artwork ships with this project. This module only manages files the
operator supplies themselves — typically downloaded from a company's own
brand or press page, under whatever terms that page sets. Each icon is named
after the shortcut it belongs to, so the dashboard can match them up.
"""

from __future__ import annotations

import shutil
from dataclasses import dataclass, field
from pathlib import Path

from .library import sniff

ICON_SUFFIXES = {".png", ".webp", ".svg", ".jpg", ".jpeg"}
MAX_ICON_BYTES = 2 * 1024 * 1024

KNOWN_SHORTCUTS = (
    "youtube",
    "disney-hotstar",
    "netflix",
    "prime-video",
    "play-store",
    "settings",
    "hdmi-1",
    "hdmi-2",
)


@dataclass
class IconReport:
    imported: list[Path] = field(default_factory=list)
    skipped: list[str] = field(default_factory=list)


def _is_svg(path: Path) -> bool:
    try:
        head = path.read_bytes()[:256].lstrip()
    except OSError:
        return False
    return head.startswith(b"<svg") or head.startswith(b"<?xml")


def import_icon(source: Path, icon_dir: Path, shortcut_id: str, *, overwrite: bool = False) -> IconReport:
    report = IconReport()
    source = Path(source)
    icon_dir = Path(icon_dir)

    if shortcut_id not in KNOWN_SHORTCUTS:
        report.skipped.append(
            f"{shortcut_id}: not a known shortcut id ({', '.join(KNOWN_SHORTCUTS)})"
        )
        return report
    if not source.is_file():
        report.skipped.append(f"{source}: not a file")
        return report
    if source.suffix.lower() not in ICON_SUFFIXES:
        report.skipped.append(f"{source.name}: unsupported extension")
        return report
    size = source.stat().st_size
    if size > MAX_ICON_BYTES:
        report.skipped.append(f"{source.name}: {size / 1024:.0f} KB exceeds the {MAX_ICON_BYTES // 1024} KB limit")
        return report
    if source.suffix.lower() != ".svg" and sniff(source) is None:
        report.skipped.append(f"{source.name}: not a recognisable image")
        return report
    if source.suffix.lower() == ".svg" and not _is_svg(source):
        report.skipped.append(f"{source.name}: does not look like SVG")
        return report

    icon_dir.mkdir(parents=True, exist_ok=True)
    dest = icon_dir / f"{shortcut_id}{source.suffix.lower()}"
    existing = [p for p in icon_dir.glob(f"{shortcut_id}.*")]
    if existing and not overwrite:
        report.skipped.append(f"{shortcut_id}: an icon is already staged (use --overwrite to replace)")
        return report
    # Copy first, remove the old file(s) second. Deleting first would destroy
    # the only copy when the source *is* the staged icon (re-importing it with
    # --overwrite), and would leave no icon at all if the copy failed.
    staging = icon_dir / f".{shortcut_id}.importing"
    shutil.copy2(source, staging)
    for p in existing:
        p.unlink()
    staging.replace(dest)
    report.imported.append(dest)
    return report


def list_icons(icon_dir: Path) -> dict[str, Path]:
    icon_dir = Path(icon_dir)
    if not icon_dir.is_dir():
        return {}
    found: dict[str, Path] = {}
    for path in sorted(icon_dir.iterdir()):
        if path.is_file() and path.stem in KNOWN_SHORTCUTS and path.suffix.lower() in ICON_SUFFIXES:
            found[path.stem] = path
    return found


def clear_icon(icon_dir: Path, shortcut_id: str) -> int:
    removed = 0
    for path in Path(icon_dir).glob(f"{shortcut_id}.*"):
        path.unlink()
        removed += 1
    return removed
