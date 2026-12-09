#!/usr/bin/env python3
"""Personal TV — laptop management tool.

Nothing in this tool touches a television. Device operations run against the
mock adapter and say so on every line of output. Real adapters are added only
after the TV model and OS version are confirmed.

    python3 main.py --help
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from backup_manager import (  # noqa: E402
    BackupError,
    DEFAULT_CONFIG_PATH,
    create_archive,
    export_config,
    load_default_config,
    restore_archive,
    validate_config,
)
from device_manager import available_adapters, create_adapter  # noqa: E402
from icon_manager import ResolveError, discover_candidates  # noqa: E402
from icon_manager import forget as icon_forget  # noqa: E402
from icon_manager import link as icon_link  # noqa: E402
from icon_manager import load_registry, publish as icon_publish, refresh as icon_refresh  # noqa: E402
from device_manager.base import DeviceCapability  # noqa: E402
from wallpaper_manager import (  # noqa: E402
    clear_icon,
    export_library,
    import_icon,
    import_images,
    list_icons,
    publish_library,
    scan_library,
)
from wallpaper_manager.icons import KNOWN_SHORTCUTS  # noqa: E402
from wallpaper_manager.library import ensure_collections  # noqa: E402

PROJECT_ROOT = HERE.parent
DEFAULT_LIBRARY = PROJECT_ROOT / "wallpapers"
DEFAULT_ICONS = PROJECT_ROOT / "icons"
DEFAULT_PUBLISH = PROJECT_ROOT / "frontend" / "public" / "wallpapers"
DEFAULT_ICON_PUBLISH = PROJECT_ROOT / "frontend" / "public" / "icons"

SAFETY_BANNER = (
    "Personal TV manager — mock mode. No television is contacted, no firmware "
    "is touched, and no launcher is replaced."
)


def _load_config(path: Path | None) -> dict:
    target = Path(path) if path else DEFAULT_CONFIG_PATH
    if not target.is_file():
        raise SystemExit(f"Configuration not found: {target}")
    try:
        return json.loads(target.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise SystemExit(f"{target} is not valid JSON: {exc}")


# ── config commands ────────────────────────────────────────────────────────
def cmd_config_show(args: argparse.Namespace) -> int:
    print(json.dumps(_load_config(args.file), indent=2))
    return 0


def cmd_config_validate(args: argparse.Namespace) -> int:
    problems = validate_config(_load_config(args.file))
    if not problems:
        print("Configuration is valid.")
        return 0
    print(f"{len(problems)} problem(s):")
    for p in problems:
        print(f"  - {p}")
    return 1


def cmd_config_init(args: argparse.Namespace) -> int:
    try:
        written = export_config(load_default_config(), Path(args.output), overwrite=args.overwrite)
    except BackupError as exc:
        print(str(exc))
        return 1
    print(f"Wrote default configuration to {written}")
    return 0


def cmd_config_set(args: argparse.Namespace) -> int:
    config = _load_config(args.file)
    node = config
    parts = args.key.split(".")
    for part in parts[:-1]:
        if not isinstance(node, dict) or part not in node:
            print(f"No such setting: {args.key}")
            return 1
        node = node[part]
    if not isinstance(node, dict) or parts[-1] not in node:
        print(f"No such setting: {args.key}")
        return 1
    try:
        value = json.loads(args.value)
    except json.JSONDecodeError:
        value = args.value
    previous = node[parts[-1]]
    node[parts[-1]] = value

    problems = validate_config(config)
    if problems:
        print("Refusing to save; the change makes the configuration invalid:")
        for p in problems:
            print(f"  - {p}")
        return 1

    target = Path(args.file) if args.file else DEFAULT_CONFIG_PATH
    export_config(config, target, overwrite=True)
    print(f"{args.key}: {previous!r} -> {value!r}  (saved to {target}; previous file kept alongside)")
    return 0


# ── backup commands ────────────────────────────────────────────────────────
def cmd_backup_export(args: argparse.Namespace) -> int:
    config = _load_config(args.file)
    try:
        path = export_config(config, Path(args.output), overwrite=args.overwrite)
    except BackupError as exc:
        print(str(exc))
        return 1
    print(f"Configuration backup written to {path}")
    return 0


def cmd_backup_archive(args: argparse.Namespace) -> int:
    config = _load_config(args.file)
    wallpapers = Path(args.wallpapers) if args.wallpapers else None
    try:
        path = create_archive(config, wallpapers, Path(args.output), overwrite=args.overwrite)
    except BackupError as exc:
        print(str(exc))
        return 1
    print(f"Archive written to {path}")
    return 0


def cmd_backup_restore(args: argparse.Namespace) -> int:
    try:
        result = restore_archive(Path(args.archive), Path(args.target), overwrite=args.overwrite)
    except BackupError as exc:
        print(str(exc))
        return 1
    print(f"Restored {result['restored']} file(s) into {args.target}")
    print(f"Archive created {result['manifest'].get('createdAt')}")
    return 0


# ── wallpaper commands ─────────────────────────────────────────────────────
def cmd_wallpaper_init(args: argparse.Namespace) -> int:
    made = ensure_collections(Path(args.library))
    print(f"Library ready at {args.library}")
    for d in made:
        print(f"  created {d.name}/")
    return 0


def cmd_wallpaper_scan(args: argparse.Namespace) -> int:
    report = scan_library(Path(args.library))
    counts = report.by_collection()
    print(f"{len(report.entries)} image(s), {report.total_bytes / 1048576:.1f} MB")
    for name, count in sorted(counts.items()):
        print(f"  {name}: {count}")
    for s in report.skipped:
        print(f"  skipped — {s}")
    return 0


def cmd_wallpaper_import(args: argparse.Namespace) -> int:
    try:
        report = import_images([Path(p) for p in args.files], Path(args.library), args.collection, overwrite=args.overwrite)
    except ValueError as exc:
        print(str(exc))
        return 1
    print(f"Imported {len(report.entries)} image(s) into '{args.collection}'.")
    for s in report.skipped:
        print(f"  skipped — {s}")
    return 0 if report.entries or not report.skipped else 1


def cmd_wallpaper_publish(args: argparse.Namespace) -> int:
    try:
        result = publish_library(Path(args.library), Path(args.target), overwrite=args.overwrite)
    except FileExistsError as exc:
        print(str(exc))
        return 1
    print(f"Published {result['published']} image(s), {result['bytes'] / 1048576:.1f} MB to {args.target}")
    print(f"Manifest: {result['manifest']}")
    for s in result["skipped"]:
        print(f"  skipped — {s}")
    for p in result["stale"]:
        print(f"  no longer in the library (left in place): {p}")
    print(
        "\nNext: rebuild the dashboard (npm run build) so the images ship with it, "
        "then open Change / Add Wallpaper and choose 'Import from laptop library'."
    )
    return 0


def cmd_wallpaper_export(args: argparse.Namespace) -> int:
    try:
        dest = export_library(Path(args.library), Path(args.output), overwrite=args.overwrite)
    except FileExistsError as exc:
        print(str(exc))
        return 1
    print(f"Library exported to {dest}")
    return 0


# ── icon commands ──────────────────────────────────────────────────────────
ICON_NOTE = (
    "Personal TV ships no brand artwork. Icons are read from the address each "
    "application publishes them at, or from files you supply. Check that the "
    "terms of the site you point at cover the use you have in mind."
)


def cmd_icon_list(args: argparse.Namespace) -> int:
    print(ICON_NOTE)
    found = list_icons(Path(args.icons))
    registry = load_registry(Path(args.icons))
    if not found:
        print(f"\nNo icons staged in {args.icons}.")
    print()
    for shortcut in KNOWN_SHORTCUTS:
        path = found.get(shortcut)
        source = registry.get(shortcut)
        if path and source and source.site:
            print(f"  {shortcut:<16} {path.name:<18} linked to {source.site}  (updated {source.updatedAt[:10]})")
        elif path:
            print(f"  {shortcut:<16} {path.name:<18} supplied by hand")
        else:
            print(f"  {shortcut:<16} —                  falls back to a plain glyph")
    return 0


def cmd_icon_link(args: argparse.Namespace) -> int:
    print(ICON_NOTE)
    try:
        source = icon_link(Path(args.icons), args.shortcut, args.site)
    except ResolveError as exc:
        print(f"\n{exc}")
        return 1
    print(f"\n{args.shortcut}: linked to {source.site}")
    print(f"  resolved to {source.url}")
    print(f"  saved as    {source.file}  (sha256 {source.sha256[:12]}…)")
    print("\nRun 'icon refresh --publish' later to pick up changes at that address.")
    return 0


def cmd_icon_probe(args: argparse.Namespace) -> int:
    print(ICON_NOTE)
    try:
        candidates = discover_candidates(args.site)
    except ResolveError as exc:
        print(f"\n{exc}")
        return 1
    print(f"\n{args.site} publishes {len(candidates)} candidate(s), best first:")
    for c in candidates[:10]:
        size = f"{c.size}px" if c.size else "unsized"
        print(f"  [{c.origin:<8}] {size:<9} {c.url}")
    return 0


def cmd_icon_refresh(args: argparse.Namespace) -> int:
    print(ICON_NOTE)
    report = icon_refresh(Path(args.icons), only=args.shortcut)
    print()
    if report.changed:
        for s in report.changed:
            print(f"  updated   {s}")
    for s in report.unchanged:
        print(f"  unchanged {s}")
    for s in report.failed:
        print(f"  failed    {s}")
    if not (report.changed or report.unchanged or report.failed):
        print("  nothing is linked yet - use 'icon link <shortcut> <site>'")

    if args.publish:
        result = icon_publish(Path(args.icons), Path(args.target))
        print(f"\nPublished {result['published']} icon(s) to {args.target}")
        for s in result["missing"]:
            print(f"  missing file for {s}")
    elif report.any_change:
        print("\nIcons changed. Run 'icon publish' and rebuild to put them on the TV.")
    return 0 if not report.failed else 1


def cmd_icon_publish(args: argparse.Namespace) -> int:
    result = icon_publish(Path(args.icons), Path(args.target))
    print(f"Published {result['published']} icon(s) to {args.target}")
    print(f"Manifest: {result['manifest']}")
    for s in result["missing"]:
        print(f"  missing file for {s}")
    print("\nRebuild the dashboard (npm run build); it picks the new icons up on its next check.")
    return 0


def cmd_icon_import(args: argparse.Namespace) -> int:
    print(ICON_NOTE)
    report = import_icon(Path(args.file), Path(args.icons), args.shortcut, overwrite=args.overwrite)
    for p in report.imported:
        print(f"Staged {p}")
    for s in report.skipped:
        print(f"  skipped — {s}")
    if report.imported:
        # A hand-supplied icon wins over the site link; otherwise the next
        # 'icon refresh' would replace it with the site's icon.
        dropped = icon_forget(Path(args.icons), args.shortcut)
        if dropped is not None:
            print(
                f"'{args.shortcut}' was linked to {dropped.site or dropped.url}; that link is removed so "
                "'icon refresh' leaves your file alone. Run 'icon link' to go back to the site's icon."
            )
    return 0 if report.imported else 1


def cmd_icon_clear(args: argparse.Namespace) -> int:
    removed = clear_icon(Path(args.icons), args.shortcut)
    print(f"Removed {removed} file(s) for '{args.shortcut}'.")
    return 0


# ── device commands ────────────────────────────────────────────────────────
def _adapter(args: argparse.Namespace):
    try:
        return create_adapter(args.adapter)
    except (NotImplementedError, KeyError) as exc:
        print(str(exc))
        raise SystemExit(2)


def _require(a, capability: DeviceCapability) -> bool:
    """Capability check before any device call, as the dashboard does."""
    if capability in a.capabilities():
        return True
    print(f"{a.display_name} does not support '{capability.value}'. Nothing was attempted.")
    return False


def cmd_device_list(_args: argparse.Namespace) -> int:
    print("Implemented adapters:")
    for key, name in available_adapters().items():
        print(f"  {key}: {name}")
    print("\nNot implemented yet (hardware details required):")
    print("  google-tv, sony-smart-tv")
    return 0


def cmd_device_detect(args: argparse.Namespace) -> int:
    a = _adapter(args)
    print(a.detect().describe())
    return 0


def cmd_device_info(args: argparse.Namespace) -> int:
    a = _adapter(args)
    a.connect()
    result = a.info()
    print(result.describe())
    info = result.data.get("info")
    if info:
        print(f"  adapter: {info.adapter_id}")
        print(f"  model: {info.model or 'unknown — verify on the physical set'}")
        print(f"  os: {info.os_version or 'unknown — verify on the physical set'}")
        print(f"  free: {'unknown' if info.free_bytes is None else f'{info.free_bytes / 1048576:.0f} MB'}")
    return 0


def cmd_device_install(args: argparse.Namespace) -> int:
    a = _adapter(args)
    if DeviceCapability.INSTALL not in a.capabilities():
        print(f"{a.display_name} cannot install. Nothing was attempted.")
        return 1
    print(a.connect().describe())
    result = a.install(args.bundle, dry_run=not args.apply)
    print(result.describe())
    if not args.apply:
        print("This was a dry run. Re-run with --apply once a real adapter exists and the TV model is verified.")
    return 0 if result.ok else 1


def cmd_device_sync(args: argparse.Namespace) -> int:
    a = _adapter(args)
    if not _require(a, DeviceCapability.SYNC_WALLPAPERS):
        return 1
    print(a.connect().describe())
    result = a.sync_wallpapers(args.library, dry_run=not args.apply)
    print(result.describe())
    return 0 if result.ok else 1


def cmd_device_push_config(args: argparse.Namespace) -> int:
    config_path = Path(args.file) if args.file else DEFAULT_CONFIG_PATH
    problems = validate_config(_load_config(config_path))
    if problems:
        print("Refusing to send an invalid configuration:")
        for p in problems:
            print(f"  - {p}")
        return 1
    a = _adapter(args)
    if not _require(a, DeviceCapability.WRITE_CONFIG):
        return 1
    print(a.connect().describe())
    result = a.push_config(str(config_path), dry_run=not args.apply)
    print(result.describe())
    return 0 if result.ok else 1


def cmd_device_relaunch(args: argparse.Namespace) -> int:
    a = _adapter(args)
    if not _require(a, DeviceCapability.RELAUNCH):
        return 1
    a.connect()
    result = a.relaunch()
    print(result.describe())
    return 0 if result.ok else 1


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="personal-tv", description=SAFETY_BANNER)
    p.add_argument("--adapter", default="mock", help="device adapter id (default: mock)")
    sub = p.add_subparsers(dest="group", required=True)

    # config
    c = sub.add_parser("config", help="project configuration").add_subparsers(dest="cmd", required=True)
    s = c.add_parser("show"); s.add_argument("--file"); s.set_defaults(func=cmd_config_show)
    s = c.add_parser("validate"); s.add_argument("--file"); s.set_defaults(func=cmd_config_validate)
    s = c.add_parser("init"); s.add_argument("output"); s.add_argument("--overwrite", action="store_true"); s.set_defaults(func=cmd_config_init)
    s = c.add_parser("set"); s.add_argument("key"); s.add_argument("value"); s.add_argument("--file"); s.set_defaults(func=cmd_config_set)

    # backup
    b = sub.add_parser("backup", help="backup and recovery").add_subparsers(dest="cmd", required=True)
    s = b.add_parser("export"); s.add_argument("output"); s.add_argument("--file"); s.add_argument("--overwrite", action="store_true"); s.set_defaults(func=cmd_backup_export)
    s = b.add_parser("archive"); s.add_argument("output"); s.add_argument("--file"); s.add_argument("--wallpapers"); s.add_argument("--overwrite", action="store_true"); s.set_defaults(func=cmd_backup_archive)
    s = b.add_parser("restore"); s.add_argument("archive"); s.add_argument("target"); s.add_argument("--overwrite", action="store_true"); s.set_defaults(func=cmd_backup_restore)

    # wallpapers
    w = sub.add_parser("wallpaper", help="wallpaper library").add_subparsers(dest="cmd", required=True)
    for name, fn in (("init", cmd_wallpaper_init), ("scan", cmd_wallpaper_scan)):
        s = w.add_parser(name); s.add_argument("--library", default=str(DEFAULT_LIBRARY)); s.set_defaults(func=fn)
    s = w.add_parser("import")
    s.add_argument("files", nargs="+"); s.add_argument("--collection", default="personal")
    s.add_argument("--library", default=str(DEFAULT_LIBRARY)); s.add_argument("--overwrite", action="store_true")
    s.set_defaults(func=cmd_wallpaper_import)
    s = w.add_parser("publish")
    s.add_argument("--library", default=str(DEFAULT_LIBRARY)); s.add_argument("--target", default=str(DEFAULT_PUBLISH))
    s.add_argument("--overwrite", action="store_true"); s.set_defaults(func=cmd_wallpaper_publish)
    s = w.add_parser("export"); s.add_argument("output"); s.add_argument("--library", default=str(DEFAULT_LIBRARY)); s.add_argument("--overwrite", action="store_true"); s.set_defaults(func=cmd_wallpaper_export)

    # icons
    i = sub.add_parser("icon", help="app icon staging (user-supplied artwork only)").add_subparsers(dest="cmd", required=True)
    s = i.add_parser("list"); s.add_argument("--icons", default=str(DEFAULT_ICONS)); s.set_defaults(func=cmd_icon_list)
    s = i.add_parser("import")
    s.add_argument("shortcut", choices=KNOWN_SHORTCUTS); s.add_argument("file")
    s.add_argument("--icons", default=str(DEFAULT_ICONS)); s.add_argument("--overwrite", action="store_true")
    s.set_defaults(func=cmd_icon_import)
    s = i.add_parser("link")
    s.add_argument("shortcut", choices=KNOWN_SHORTCUTS); s.add_argument("site", help="the site that publishes the app, e.g. example.com")
    s.add_argument("--icons", default=str(DEFAULT_ICONS)); s.set_defaults(func=cmd_icon_link)
    s = i.add_parser("probe"); s.add_argument("site"); s.set_defaults(func=cmd_icon_probe)
    s = i.add_parser("refresh")
    s.add_argument("--shortcut", choices=KNOWN_SHORTCUTS, default=None)
    s.add_argument("--icons", default=str(DEFAULT_ICONS)); s.add_argument("--target", default=str(DEFAULT_ICON_PUBLISH))
    s.add_argument("--publish", action="store_true", help="publish straight after refreshing")
    s.set_defaults(func=cmd_icon_refresh)
    s = i.add_parser("publish"); s.add_argument("--icons", default=str(DEFAULT_ICONS)); s.add_argument("--target", default=str(DEFAULT_ICON_PUBLISH)); s.set_defaults(func=cmd_icon_publish)
    s = i.add_parser("clear"); s.add_argument("shortcut", choices=KNOWN_SHORTCUTS); s.add_argument("--icons", default=str(DEFAULT_ICONS)); s.set_defaults(func=cmd_icon_clear)

    # device
    d = sub.add_parser("device", help="device operations (mock only)").add_subparsers(dest="cmd", required=True)
    d.add_parser("list").set_defaults(func=cmd_device_list)
    d.add_parser("detect").set_defaults(func=cmd_device_detect)
    d.add_parser("info").set_defaults(func=cmd_device_info)
    d.add_parser("relaunch").set_defaults(func=cmd_device_relaunch)
    s = d.add_parser("install"); s.add_argument("bundle"); s.add_argument("--apply", action="store_true"); s.set_defaults(func=cmd_device_install)
    s = d.add_parser("sync"); s.add_argument("--library", default=str(DEFAULT_LIBRARY)); s.add_argument("--apply", action="store_true"); s.set_defaults(func=cmd_device_sync)
    s = d.add_parser("push-config"); s.add_argument("--file"); s.add_argument("--apply", action="store_true"); s.set_defaults(func=cmd_device_push_config)

    return p


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.group == "device":
        print(SAFETY_BANNER)
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
