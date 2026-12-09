#!/usr/bin/env python3
"""Preview or install Office Swarm source files, skills, and optional personal layout integration."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import sys
import tempfile
import uuid

PROJECT = Path(__file__).resolve().parents[1]
MOD_FILES = (
    "main.js",
    "mod.json",
    "jsconfig.json",
    "swarm.py",
    "swarm.svg",
    "board.svg",
    "graph.svg",
    "expand.svg",
    "peek.svg",
    "refresh.svg",
    "send.svg",
    "bee-queen.svg",
    "avatar-queen.svg",
    "bee-worker-blue.svg",
    "avatar-worker-blue.svg",
    "bee-worker-violet.svg",
    "avatar-worker-violet.svg",
    "bee-worker-amber.svg",
    "avatar-worker-amber.svg",
    "bee-worker-emerald.svg",
    "avatar-worker-emerald.svg",
    "bee-worker-muted.svg",
    "avatar-worker-muted.svg",
    "search.svg",
    "filter.svg",
    "play.svg",
    "pause.svg",
    "skip-start.svg",
    "chev-left.svg",
    "chev-right.svg",
    "chev-down.svg",
    "check.svg",
)


def safe_path(path: Path) -> Path:
    """Refuse redirected installation paths, including symlinked parents."""
    path = Path(path)
    for current in (path, *path.parents):
        if current.is_symlink():
            raise ValueError("Refusing symbolic link: " + str(current))
    return path


def atomic_write(path: Path, data: bytes, mode: int) -> None:
    safe_path(path)
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    fd, temporary = tempfile.mkstemp(prefix=".swarm-install-", dir=str(path.parent))
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        os.chmod(temporary, mode)
        safe_path(path)
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def build_file_plan(
    app_home: Path,
    pi_agent_dir: Path,
    agents_dir: Path,
    claude_dir: Path,
    agy_config_dir: Path,
    with_adapters: bool,
):
    files = [
        (PROJECT / "mods/office-swarm" / name, app_home / "mods/office-swarm" / name, 0o755 if name == "swarm.py" else 0o644)
        for name in MOD_FILES
    ]
    if with_adapters:
        files.append((
            PROJECT / "extensions/office-swarm.ts",
            pi_agent_dir / "extensions/office-swarm.ts",
            0o644,
        ))
        files.append((
            PROJECT / "skills/office-swarm/SKILL.md",
            agents_dir / "skills/office-swarm/SKILL.md",
            0o644,
        ))
        files.append((
            PROJECT / "skills/office-swarm/SKILL.md",
            agy_config_dir / "skills/office-swarm/SKILL.md",
            0o644,
        ))
        files.append((
            PROJECT / "adapters/claude/commands/office-swarm.md",
            claude_dir / "commands/office-swarm.md",
            0o644,
        ))
    return files


def find_node(node: dict, target_id: str) -> dict | None:
    if isinstance(node, dict):
        if node.get("id") == target_id:
            return node
        for child in node.get("children") or []:
            found = find_node(child, target_id)
            if found is not None:
                return found
    return None


def compute_ui_integration_patches(app_home: Path) -> list[tuple[str, Path, bytes]]:
    """Prepare idempotent patches for personal cloned layout (main-timers.json) and personal tab bar (tabs-timers)."""
    patches: list[tuple[str, Path, bytes]] = []
    layout_path = app_home / "layouts/main-timers.json"
    if layout_path.exists():
        safe_path(layout_path)
        tree = json.loads(layout_path.read_text(encoding="utf-8"))
        # Never edit Herdr's shipped read-only layouts; only personal layouts / clones.
        if isinstance(tree, dict) and tree.get("cloned_from"):
            panel_body = find_node(tree, "panel-body")
            if panel_body and isinstance(panel_body.get("children"), list):
                has_swarm = any(
                    isinstance(c, dict) and (c.get("id") == "office-swarm" or (c.get("content") or {}).get("mod") == "office-swarm")
                    for c in panel_body["children"]
                )
                if not has_swarm:
                    panel_body["children"].append({
                        "id": "office-swarm",
                        "type": "block",
                        "content": {"mod": "office-swarm"},
                    })
                    encoded = (json.dumps(tree, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
                    patches.append(("personal-layout", layout_path, encoded))

    tabs_mod = app_home / "mods/tabs-timers/main.js"
    if tabs_mod.exists():
        safe_path(tabs_mod)
        src = tabs_mod.read_text(encoding="utf-8")
        if '"office-swarm"' not in src:
            old_enabled = 'const enabled = basePanels.includes("context-bridge") ? basePanels : [...basePanels, "context-bridge"];'
            new_enabled = (
                'const withBridge = basePanels.includes("context-bridge") ? basePanels : [...basePanels, "context-bridge"];\n'
                '    const enabled = withBridge.includes("office-swarm") ? withBridge : [...withBridge, "office-swarm"];'
            )
            old_btn = '.when(enabled.includes("context-bridge"), el => el.child(panelButton("context-bridge", "Bridge", "mods/context-bridge/bridge.svg")))'
            new_btn = (
                old_btn
                + '\n      .when(enabled.includes("swarm"), el => el.child(panelButton("office-swarm", "Swarm", "mods/office-swarm/swarm.svg")))'
            )
            if old_enabled in src and old_btn in src:
                updated = src.replace(old_enabled, new_enabled, 1).replace(old_btn, new_btn, 1)
                patches.append(("personal-tabs-mod", tabs_mod, updated.encode("utf-8")))

    keys_path = app_home / "keys.json"
    if keys_path.exists():
        safe_path(keys_path)
        keys_obj = json.loads(keys_path.read_text(encoding="utf-8"))
        if isinstance(keys_obj, dict):
            glob = keys_obj.setdefault("global", {})
            changed = False
            if isinstance(glob, dict):
                if "cmd-alt-s" not in glob:
                    glob["cmd-alt-s"] = "office-swarm.toggle"
                    changed = True
                if "cmd-shift-s" not in glob:
                    glob["cmd-shift-s"] = {"command": "mod.open", "args": {"name": "office-swarm"}}
                    changed = True
            if changed:
                encoded = (json.dumps(keys_obj, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
                patches.append(("keys", keys_path, encoded))

    return patches


def preflight(files, replace: bool = False):
    changes = []
    for source, target, mode in files:
        safe_path(source)
        safe_path(target)
        data = source.read_bytes()
        if target.exists():
            if not target.is_file():
                raise ValueError("Not a regular file: " + str(target))
            if target.read_bytes() == data:
                continue
            if not replace:
                raise ValueError("Existing file differs; review it, then pass --replace: " + str(target))
        changes.append((str(source.relative_to(PROJECT)), target, data, mode))
    return changes


def apply_changes(changes, home: Path):
    backup_root = home / ".config/office-swarm/backups" / ("install-" + uuid.uuid4().hex[:12])
    existing = [(label, target) for label, target, _data, _mode in changes if target.exists()]
    for label, target in existing:
        safe_label = label.lstrip("/").replace("..", "__")
        backup_file = backup_root / safe_label
        atomic_write(backup_file, target.read_bytes(), 0o600)
    for _label, target, data, mode in changes:
        atomic_write(target, data, mode)
    return backup_root if existing else None


def main(argv: list[str] | None = None) -> int:
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--apply", action="store_true", help="Write validated files")
    mode.add_argument("--dry-run", action="store_true", help="Preview changes without writing (default)")
    parser.add_argument("--replace", action="store_true", help="Allow overwriting modified target files (backs up first)")
    parser.add_argument("--no-adapters", action="store_true", help="Install only the Herdr mod without Pi/Skill/Claude files")
    parser.add_argument(
        "--integrate-herdr-ui",
        action="store_true",
        help="Also wire Swarm button & stack slot into personal cloned layout (main-timers / tabs-timers) and non-conflicting shortcuts",
    )
    parser.add_argument("--home", type=Path, help="Override target user home directory")
    parser.add_argument("--app-home", type=Path, help="Override Herdr app home directory")
    parser.add_argument("--pi-agent-dir", type=Path, help="Override Pi agent directory")
    parser.add_argument("--agents-dir", type=Path, help="Override shared ~/.agents directory")
    parser.add_argument("--claude-dir", type=Path, help="Override ~/.claude directory")
    parser.add_argument("--agy-config-dir", type=Path, help="Override ~/.gemini/config global Antigravity directory")
    args = parser.parse_args(argv)

    home = (args.home or Path.home()).expanduser().resolve()
    app_home = (
        args.app_home
        or (Path(os.environ["HERDR_APP_HOME"]) if not args.home and os.environ.get("HERDR_APP_HOME") else home / ".config/herdr-app")
    ).expanduser().absolute()
    pi_agent_dir = (args.pi_agent_dir or home / ".pi/agent").expanduser().absolute()
    agents_dir = (args.agents_dir or home / ".agents").expanduser().absolute()
    claude_dir = (args.claude_dir or home / ".claude").expanduser().absolute()
    agy_config_dir = (args.agy_config_dir or home / ".gemini/config").expanduser().absolute()

    try:
        files = build_file_plan(
            app_home,
            pi_agent_dir,
            agents_dir,
            claude_dir,
            agy_config_dir,
            with_adapters=not args.no_adapters,
        )
        changes = preflight(files, replace=args.replace or not args.apply)
        if args.integrate_herdr_ui:
            for label, target, data in compute_ui_integration_patches(app_home):
                changes.append((f"ui-integration/{label}/{target.name}", target, data, 0o644))

        for _label, target, _data, _mode in changes:
            op = "replace" if target.exists() else "install"
            prefix = op.capitalize() if args.apply else f"Would {op}"
            print(f"{prefix}: {target}")

        if not changes:
            print("Already up to date (0 changes needed).")
            return 0

        if args.apply:
            backup = apply_changes(changes, home)
            print(f"Installed {len(changes)} item(s).")
            if backup:
                print(f"Backed up previous files (0600) to: {backup}")
        else:
            print("Dry run only. Re-run with --apply to write changes.")
        return 0
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        print("Office Swarm installation refused: " + str(exc), file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
