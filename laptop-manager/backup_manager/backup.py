"""Configuration backup, restore and validation.

Everything here refuses to overwrite by default. A restore writes to a new
path, or to an existing one only when the caller passes ``overwrite=True``,
and it always writes a timestamped copy of whatever it is about to replace.
"""

from __future__ import annotations

import json
import shutil
import zipfile
from datetime import datetime
from pathlib import Path
import os
from typing import Any, BinaryIO, Callable

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_CONFIG_PATH = PROJECT_ROOT / "config" / "default.json"
SCHEMA_PATH = PROJECT_ROOT / "config" / "schema.json"

ARCHIVE_CONFIG_NAME = "config.json"
ARCHIVE_WALLPAPER_DIR = "wallpapers"
ARCHIVE_MANIFEST = "manifest.json"
IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp", ".avif"}


class BackupError(RuntimeError):
    """Raised when a backup operation cannot proceed safely."""


def load_default_config() -> dict[str, Any]:
    return json.loads(DEFAULT_CONFIG_PATH.read_text(encoding="utf-8"))


def _schema() -> dict[str, Any]:
    return json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))


def validate_config(config: Any) -> list[str]:
    """Checks a configuration against config/schema.json.

    A small hand-written validator covering the subset of JSON Schema the
    project file uses, so the tool has no third-party dependency. Returns a
    list of human-readable problems; empty means valid.
    """
    return _validate_node(config, _schema(), "config")


def _validate_node(value: Any, schema: dict[str, Any], path: str) -> list[str]:
    problems: list[str] = []
    expected = schema.get("type")

    if expected == "object":
        if not isinstance(value, dict):
            return [f"{path}: expected an object"]
        for key in schema.get("required", []):
            if key not in value:
                problems.append(f"{path}.{key}: missing")
        for key, sub in schema.get("properties", {}).items():
            if key in value:
                problems += _validate_node(value[key], sub, f"{path}.{key}")
        if schema.get("additionalProperties") is False:
            for key in value:
                if key not in schema.get("properties", {}):
                    problems.append(f"{path}.{key}: not a recognised setting")
        return problems

    if expected == "array":
        if not isinstance(value, list):
            return [f"{path}: expected an array"]
        item_schema = schema.get("items")
        if isinstance(item_schema, dict):
            for i, item in enumerate(value):
                problems += _validate_node(item, item_schema, f"{path}[{i}]")
        return problems

    if expected in {"number", "integer"}:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            return [f"{path}: expected a number"]
        if expected == "integer" and int(value) != value:
            problems.append(f"{path}: expected a whole number")
        if "minimum" in schema and value < schema["minimum"]:
            problems.append(f"{path}: {value} is below the minimum {schema['minimum']}")
        if "maximum" in schema and value > schema["maximum"]:
            problems.append(f"{path}: {value} is above the maximum {schema['maximum']}")
        return problems

    if expected == "string":
        if not isinstance(value, str):
            return [f"{path}: expected a string"]
    elif expected == "boolean":
        if not isinstance(value, bool):
            return [f"{path}: expected true or false"]

    if "enum" in schema and value not in schema["enum"]:
        problems.append(f"{path}: {value!r} is not one of {schema['enum']}")

    types = schema.get("anyOf")
    if types:
        if not any(not _validate_node(value, sub, path) for sub in types):
            problems.append(f"{path}: does not match any allowed form")

    return problems


def export_config(config: dict[str, Any], destination: Path, *, overwrite: bool = False) -> Path:
    destination = Path(destination)
    if destination.exists() and not overwrite:
        raise BackupError(f"{destination} already exists. Pass --overwrite to replace it.")
    if destination.exists():
        _keep_previous(destination)
    destination.parent.mkdir(parents=True, exist_ok=True)
    data = _json_bytes(config)
    _atomic_write(destination, lambda fh: fh.write(data))
    return destination


def _atomic_write(path: Path, write: Callable[[BinaryIO], None]) -> None:
    """Writes ``path`` through a hidden sibling file, then swaps it in.

    A crash or error part-way through leaves the old file (or no file) in
    place, never a truncated one; the partial file is removed.
    """
    path = Path(path)
    partial = path.with_name(f".{path.name}.partial")
    try:
        with partial.open("wb") as fh:
            write(fh)
        os.replace(partial, path)
    except BaseException:
        partial.unlink(missing_ok=True)
        raise


def _json_bytes(value: Any) -> bytes:
    return (json.dumps(value, indent=2) + "\n").encode("utf-8")


def _keep_previous(path: Path) -> Path:
    """Copies ``path`` aside before it is replaced.

    The stamp has one-second resolution, so two replacements inside the same
    second would otherwise reuse the name and overwrite the first copy — the
    one holding the original data. A counter keeps every copy distinct.
    """
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    backup = path.with_name(f"{path.stem}.replaced-{stamp}{path.suffix}")
    n = 1
    while backup.exists():
        backup = path.with_name(f"{path.stem}.replaced-{stamp}-{n}{path.suffix}")
        n += 1
    shutil.copy2(path, backup)
    return backup


def create_archive(
    config: dict[str, Any],
    wallpaper_dir: Path | None,
    destination: Path,
    *,
    overwrite: bool = False,
) -> Path:
    """Writes a .ptvbak archive holding the configuration and, optionally,
    the wallpaper images it refers to."""
    destination = Path(destination)
    if destination.exists() and not overwrite:
        raise BackupError(f"{destination} already exists. Pass --overwrite to replace it.")
    problems = validate_config(config)
    if problems:
        raise BackupError("Refusing to archive an invalid configuration:\n  " + "\n  ".join(problems))

    files: list[Path] = []
    if wallpaper_dir is not None:
        wallpaper_dir = Path(wallpaper_dir)
        if not wallpaper_dir.is_dir():
            raise BackupError(f"Wallpaper directory not found: {wallpaper_dir}")
        files = sorted(p for p in wallpaper_dir.iterdir() if p.is_file() and p.suffix.lower() in IMAGE_SUFFIXES)

    destination.parent.mkdir(parents=True, exist_ok=True)
    if destination.exists():
        # --overwrite was given: the archive being replaced may be the only
        # good copy, so it is kept alongside, exactly as restore does.
        _keep_previous(destination)
    manifest = {
        "kind": "personal-tv-archive",
        "archiveVersion": 1,
        "createdAt": datetime.now().astimezone().isoformat(timespec="seconds"),
        "wallpaperCount": len(files),
        "wallpapers": [p.name for p in files],
    }

    def write(fh: BinaryIO) -> None:
        with zipfile.ZipFile(fh, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr(ARCHIVE_MANIFEST, json.dumps(manifest, indent=2))
            zf.writestr(ARCHIVE_CONFIG_NAME, json.dumps(config, indent=2))
            for p in files:
                zf.write(p, f"{ARCHIVE_WALLPAPER_DIR}/{p.name}")

    _atomic_write(destination, write)
    return destination


def _safe_member_name(name: str) -> str:
    """The flattened file name an archive member restores to.

    Raises for anything that is not a plain image file name: an empty name,
    ``.``/``..``, a backslash or drive separator (which Windows would treat as
    a path), or a suffix that is not an image.
    """
    base = name.rsplit("/", 1)[-1]
    if (
        base in {"", ".", ".."}
        or "\\" in base
        or ":" in base
        or Path(base).suffix.lower() not in IMAGE_SUFFIXES
    ):
        raise BackupError(f"The archive holds an unsafe or unexpected entry {name!r}. Nothing was written.")
    return base


def restore_archive(
    archive: Path,
    target_dir: Path,
    *,
    overwrite: bool = False,
) -> dict[str, Any]:
    """Unpacks an archive into ``target_dir``.

    Existing files are never silently replaced: without ``overwrite`` the
    restore stops and lists what it would have clobbered.
    """
    archive = Path(archive)
    target_dir = Path(target_dir)
    if not archive.is_file():
        raise BackupError(f"Archive not found: {archive}")

    with zipfile.ZipFile(archive) as zf:
        names = set(zf.namelist())
        if ARCHIVE_MANIFEST not in names or ARCHIVE_CONFIG_NAME not in names:
            raise BackupError("That file is not a Personal TV archive.")
        manifest = json.loads(zf.read(ARCHIVE_MANIFEST))
        if manifest.get("kind") != "personal-tv-archive":
            raise BackupError("That file is not a Personal TV archive.")
        if manifest.get("archiveVersion") != 1:
            raise BackupError(f"Archive version {manifest.get('archiveVersion')} is not supported.")

        config = json.loads(zf.read(ARCHIVE_CONFIG_NAME))
        problems = validate_config(config)
        if problems:
            raise BackupError("The archive holds an invalid configuration:\n  " + "\n  ".join(problems))

        planned: list[Path] = [target_dir / ARCHIVE_CONFIG_NAME]
        members = sorted(n for n in names if n.startswith(f"{ARCHIVE_WALLPAPER_DIR}/") and not n.endswith("/"))
        # Every member is checked before anything is written, so a crafted or
        # damaged archive is refused whole instead of half-restored.
        outputs: dict[str, str] = {}
        for name in members:
            base = _safe_member_name(name)
            if base in outputs.values():
                raise BackupError(f"The archive holds two wallpapers named {base!r}. Nothing was written.")
            outputs[name] = base
            planned.append(target_dir / ARCHIVE_WALLPAPER_DIR / base)

        clashes = [p for p in planned if p.exists()]
        if clashes and not overwrite:
            listing = "\n  ".join(str(p) for p in clashes[:10])
            raise BackupError(
                f"{len(clashes)} file(s) already exist and would be replaced. "
                f"Nothing was written. Pass --overwrite to proceed.\n  {listing}"
            )

        target_dir.mkdir(parents=True, exist_ok=True)
        (target_dir / ARCHIVE_WALLPAPER_DIR).mkdir(exist_ok=True)
        for p in clashes:
            _keep_previous(p)

        config_bytes = _json_bytes(config)
        _atomic_write(target_dir / ARCHIVE_CONFIG_NAME, lambda fh: fh.write(config_bytes))
        for name in members:
            # Flatten deliberately: never honour a path from inside an archive.
            out = target_dir / ARCHIVE_WALLPAPER_DIR / outputs[name]

            def copy(fh: BinaryIO, member: str = name) -> None:
                with zf.open(member) as src:
                    shutil.copyfileobj(src, fh)

            _atomic_write(out, copy)

    return {"manifest": manifest, "config": config, "restored": len(members) + 1}
