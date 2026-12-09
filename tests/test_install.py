from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

PROJECT = Path(__file__).resolve().parents[1]
INSTALLER = PROJECT / "scripts/install.py"


class InstallerTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.home = Path(self.tmp.name) / "home"
        self.app_home = self.home / ".config/herdr-app"
        (self.app_home / "layouts").mkdir(parents=True)
        (self.app_home / "mods/tabs-timers").mkdir(parents=True)

        # Synthetic personal cloned layout + tabs-timers mod + keys.json
        (self.app_home / "layouts/main-timers.json").write_text(
            json.dumps({
                "id": "root",
                "cloned_from": {"name": "main", "version": "0.1.12"},
                "children": [{
                    "id": "panel",
                    "children": [{
                        "id": "panel-body",
                        "type": "stack",
                        "children": [
                            {"id": "files", "type": "block", "content": {"mod": "files"}},
                            {"id": "context-bridge", "type": "block", "content": {"mod": "context-bridge"}},
                        ],
                    }],
                }],
            }),
            encoding="utf-8",
        )
        (self.app_home / "mods/tabs-timers/main.js").write_text(
            'const basePanels = shared("workspace.panels") ?? ["files", "changes"];\n'
            '    const enabled = basePanels.includes("context-bridge") ? basePanels : [...basePanels, "context-bridge"];\n'
            '      .when(enabled.includes("context-bridge"), el => el.child(panelButton("context-bridge", "Bridge", "mods/context-bridge/bridge.svg")))\n',
            encoding="utf-8",
        )
        (self.app_home / "keys.json").write_text(
            json.dumps({"global": {"cmd-alt-b": "tabs-timers.bridge"}}),
            encoding="utf-8",
        )

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def run_installer(self, *args: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            [sys.executable, str(INSTALLER), "--home", str(self.home), *args],
            capture_output=True,
            text=True,
        )

    def test_dry_run_apply_idempotence_replace_backup_and_symlink_refusal(self) -> None:
        dry = self.run_installer("--dry-run", "--integrate-herdr-ui")
        self.assertEqual(dry.returncode, 0, msg=dry.stderr)
        self.assertFalse((self.app_home / "mods/office-swarm/main.js").exists())

        applied = self.run_installer("--apply", "--integrate-herdr-ui")
        self.assertEqual(applied.returncode, 0, msg=applied.stderr)
        self.assertTrue((self.app_home / "mods/office-swarm/main.js").is_file())
        for icon in ("bee-queen.svg", "avatar-queen.svg", "avatar-worker-blue.svg", "play.svg", "search.svg", "check.svg"):
            self.assertTrue((self.app_home / "mods/office-swarm" / icon).is_file(), f"missing installed asset {icon}")
        self.assertTrue((self.home / ".agents/skills/office-swarm/SKILL.md").is_file())
        self.assertTrue((self.home / ".gemini/config/skills/office-swarm/SKILL.md").is_file())
        self.assertTrue((self.home / ".pi/agent/extensions/office-swarm.ts").is_file())
        self.assertTrue((self.home / ".claude/commands/office-swarm.md").is_file())

        # Personal layout and tabs-timers were wired cleanly
        patched_layout = json.loads((self.app_home / "layouts/main-timers.json").read_text(encoding="utf-8"))
        panel_children = patched_layout["children"][0]["children"][0]["children"]
        self.assertTrue(any(c["id"] == "office-swarm" for c in panel_children))
        self.assertIn('"office-swarm"', (self.app_home / "mods/tabs-timers/main.js").read_text(encoding="utf-8"))

        # Re-running is idempotent (0 changes needed)
        again = self.run_installer("--apply", "--integrate-herdr-ui")
        self.assertEqual(again.returncode, 0)
        self.assertIn("Already up to date", again.stdout)

        # Modified file refuses without --replace, and backs up (0600) with --replace
        target_js = self.app_home / "mods/office-swarm/main.js"
        target_js.write_text("// local edit\n", encoding="utf-8")
        refused = self.run_installer("--apply")
        self.assertNotEqual(refused.returncode, 0)

        replaced = self.run_installer("--apply", "--replace")
        self.assertEqual(replaced.returncode, 0, msg=replaced.stderr)
        swarm_backups = list((self.home / ".config/office-swarm/backups").rglob("mods/office-swarm/main.js"))
        ui_backups = list((self.home / ".config/office-swarm/backups").rglob("ui-integration/personal-tabs-mod/main.js"))
        self.assertEqual(len(swarm_backups), 1)
        self.assertEqual(len(ui_backups), 1)
        self.assertEqual(os.stat(swarm_backups[0]).st_mode & 0o777, 0o600)

        # Symlink target is strictly refused
        target_js.unlink()
        os.symlink("/tmp/somewhere", target_js)
        sym_refused = self.run_installer("--apply", "--replace")
        self.assertNotEqual(sym_refused.returncode, 0)
        self.assertIn("symbolic link", sym_refused.stderr)


if __name__ == "__main__":
    unittest.main()
