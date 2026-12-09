"""Keeps track of where each shortcut's icon comes from, and keeps it current.

`sources.json` records, per shortcut, the site it was resolved from, the exact
URL that answered, and the SHA-256 of the bytes. A refresh re-resolves every
entry and rewrites only the ones whose bytes actually changed, so a brand
redesigning its icon propagates on the next refresh and an unchanged icon
costs nothing.
"""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass
from datetime import datetime
from pathlib import Path

from .resolver import Opener, ResolveError, _default_opener, fetch_icon, resolve

REGISTRY_NAME = "sources.json"
PUBLISH_MANIFEST = "manifest.json"
REGISTRY_VERSION = 1


@dataclass
class IconSource:
    shortcut: str
    site: str | None
    url: str
    file: str
    sha256: str
    updatedAt: str

    @classmethod
    def from_dict(cls, raw: dict) -> "IconSource":
        return cls(
            shortcut=str(raw.get("shortcut", "")),
            site=raw.get("site"),
            url=str(raw.get("url", "")),
            file=str(raw.get("file", "")),
            sha256=str(raw.get("sha256", "")),
            updatedAt=str(raw.get("updatedAt", "")),
        )


def _now() -> str:
    return datetime.now().astimezone().isoformat(timespec="seconds")


def load_registry(icon_dir: Path) -> dict[str, IconSource]:
    path = Path(icon_dir) / REGISTRY_NAME
    if not path.is_file():
        return {}
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return {}
    if raw.get("version") != REGISTRY_VERSION:
        return {}
    out: dict[str, IconSource] = {}
    for entry in raw.get("sources", []) or []:
        if isinstance(entry, dict) and entry.get("shortcut"):
            source = IconSource.from_dict(entry)
            out[source.shortcut] = source
    return out


def save_registry(icon_dir: Path, sources: dict[str, IconSource]) -> Path:
    icon_dir = Path(icon_dir)
    icon_dir.mkdir(parents=True, exist_ok=True)
    path = icon_dir / REGISTRY_NAME
    body = {
        "version": REGISTRY_VERSION,
        "updatedAt": _now(),
        "sources": [asdict(s) for s in sorted(sources.values(), key=lambda s: s.shortcut)],
    }
    path.write_text(json.dumps(body, indent=2) + "\n", encoding="utf-8")
    return path


def _write_icon(icon_dir: Path, shortcut: str, data: bytes, suffix: str) -> str:
    icon_dir = Path(icon_dir)
    icon_dir.mkdir(parents=True, exist_ok=True)
    # One file per shortcut: drop any copy with a different extension so a
    # format change does not leave two icons behind.
    for stale in icon_dir.glob(f"{shortcut}.*"):
        if stale.name != REGISTRY_NAME:
            stale.unlink()
    name = f"{shortcut}{suffix}"
    (icon_dir / name).write_bytes(data)
    return name


def link(icon_dir: Path, shortcut: str, site: str, opener: Opener = _default_opener) -> IconSource:
    """Points a shortcut at a site and pulls that site's own icon now."""
    icon = resolve(site, opener)
    name = _write_icon(Path(icon_dir), shortcut, icon.data, icon.suffix)
    sources = load_registry(icon_dir)
    sources[shortcut] = IconSource(shortcut, site, icon.url, name, icon.sha256, _now())
    save_registry(icon_dir, sources)
    return sources[shortcut]


def forget(icon_dir: Path, shortcut: str) -> IconSource | None:
    """Stops tracking a shortcut's site, leaving its icon file alone.

    Used when a file is imported by hand over a linked shortcut: without it,
    the next `refresh` would see the hand icon's hash differ from the site's
    and replace it.
    """
    sources = load_registry(icon_dir)
    removed = sources.pop(shortcut, None)
    if removed is not None:
        save_registry(icon_dir, sources)
    return removed


@dataclass
class RefreshReport:
    changed: list[str]
    unchanged: list[str]
    failed: list[str]

    @property
    def any_change(self) -> bool:
        return bool(self.changed)


def refresh(icon_dir: Path, opener: Opener = _default_opener, only: str | None = None) -> RefreshReport:
    """Re-resolves every linked shortcut and rewrites those that changed."""
    sources = load_registry(icon_dir)
    report = RefreshReport([], [], [])

    for shortcut, source in sorted(sources.items()):
        if only and shortcut != only:
            continue
        try:
            # Re-resolving from the site (not the stored URL) is deliberate:
            # a redesign often moves the file as well as changing it.
            icon = resolve(source.site, opener) if source.site else fetch_icon(source.url, opener)
        except ResolveError as exc:
            report.failed.append(f"{shortcut}: {exc}")
            continue
        except Exception as exc:
            report.failed.append(f"{shortcut}: {exc}")
            continue

        if icon.sha256 == source.sha256:
            report.unchanged.append(shortcut)
            continue

        name = _write_icon(Path(icon_dir), shortcut, icon.data, icon.suffix)
        sources[shortcut] = IconSource(shortcut, source.site, icon.url, name, icon.sha256, _now())
        report.changed.append(shortcut)

    save_registry(icon_dir, sources)
    return report


def publish(icon_dir: Path, target: Path) -> dict:
    """Copies the icons the dashboard should fetch, with a manifest.

    The manifest carries each icon's SHA-256, which is how the dashboard knows
    an icon changed without downloading it again. The hash is computed from
    the bytes actually being published rather than copied from the registry,
    so a file replaced by hand after it was linked can never be announced
    under its old hash (the dashboard would then keep the stale icon).

    Icons staged by hand with ``icon import`` have no registry entry; they
    are published too, since staging them has no other purpose.
    """
    import hashlib

    from wallpaper_manager.icons import list_icons

    icon_dir = Path(icon_dir)
    target = Path(target)
    sources = load_registry(icon_dir)

    chosen: dict[str, tuple[Path, str | None, str]] = {}
    missing: list[str] = []
    for shortcut, source in sorted(sources.items()):
        src = icon_dir / source.file
        if src.is_file():
            chosen[shortcut] = (src, source.url, source.updatedAt)
        else:
            missing.append(shortcut)
    for shortcut, path in list_icons(icon_dir).items():
        if shortcut not in chosen:
            stamp = datetime.fromtimestamp(path.stat().st_mtime).astimezone().isoformat(timespec="seconds")
            chosen[shortcut] = (path, None, stamp)
            if shortcut in missing:
                missing.remove(shortcut)

    target.mkdir(parents=True, exist_ok=True)
    items = []
    for shortcut, (src, url, updated) in sorted(chosen.items()):
        data = src.read_bytes()
        (target / src.name).write_bytes(data)
        item = {"shortcut": shortcut, "file": src.name, "sha256": hashlib.sha256(data).hexdigest(), "updatedAt": updated}
        if url:
            item["url"] = url
        items.append(item)

    manifest = {
        "kind": "personal-tv-icon-manifest",
        "manifestVersion": 1,
        "generatedAt": _now(),
        "items": items,
    }
    (target / PUBLISH_MANIFEST).write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return {"published": len(items), "missing": missing, "manifest": target / PUBLISH_MANIFEST}
