from __future__ import annotations

import argparse
import importlib.util
import json
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

PROJECT = Path(__file__).resolve().parents[1]
SWARM_SCRIPT = PROJECT / "mods/office-swarm/swarm.py"


class SwarmCoreTests(unittest.TestCase):
    def setUp(self) -> None:
        # Keep the developer's global/system git config (identity, hooks, templates) out of the test repos
        env_patch = mock.patch.dict(os.environ, {"GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1"})
        env_patch.start()
        self.addCleanup(env_patch.stop)
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.swarm_home = self.root / "swarm-data"
        self.app_home = self.root / "herdr-app"
        self.app_home.mkdir(parents=True)
        self.wt_root = self.root / "worktrees"
        (self.app_home / "settings.json").write_text(
            json.dumps({"worktrees": {"directory": str(self.wt_root)}}),
            encoding="utf-8",
        )

        # Create a fake hc script that records every invocation and serves controllable terminal states
        self.hc_log = self.root / "hc-calls.jsonl"
        self.mock_terms_file = self.root / "terminals.json"
        self.mock_terms: dict[str, dict] = {
            "t10": {"address": "t10", "state": "live", "status": "idle", "agent": "claude-code", "cwd": str(self.root)},
        }
        self._write_terms()

        self.fake_hc = self.root / "fake-hc.py"
        self.fake_hc.write_text(
            """#!/usr/bin/env python3
from __future__ import annotations

import json, os, sys
from pathlib import Path

args = sys.argv[1:]
log_path = Path(os.environ["TEST_HC_LOG"])
terms_path = Path(os.environ["TEST_HC_TERMS"])
with log_path.open("a", encoding="utf-8") as fh:
    fh.write(json.dumps(args, ensure_ascii=False) + "\\n")

terms = json.loads(terms_path.read_text(encoding="utf-8"))
cmd = args[0] if args else ""
if cmd == "ls":
    print(json.dumps({"terminals": list(terms.values())}))
elif cmd == "get":
    if os.environ.get("TEST_HC_GET_FAIL") == "1":
        sys.stderr.write("get failed\\n")
        sys.exit(8)
    addr = args[1]
    if addr in terms:
        item = dict(terms[addr])
        if "status_on_get" in item:
            item["status"] = item.pop("status_on_get")
        print(json.dumps(item))
    else:
        sys.exit(3)
elif cmd == "run":
    if os.environ.get("TEST_HC_FAIL_RUN") == "1":
        sys.stderr.write("spawn refused\\n")
        sys.exit(7)
    next_id = f"t{100 + len(terms)}"
    sep = args.index("--") if "--" in args else len(args)
    argv = args[sep + 1:]
    terms[next_id] = {"address": next_id, "state": "live", "status": "working", "argv": argv}
    terms_path.write_text(json.dumps(terms), encoding="utf-8")
    print(json.dumps({"address": next_id}))
elif cmd == "send":
    if os.environ.get("TEST_HC_FAIL_SEND") == "1":
        sys.stderr.write("send failed\\n")
        sys.exit(8)
    addr = args[1]
    t = terms.get(addr)
    if not t or t.get("state") != "live":
        sys.exit(11)
    if t.get("status") == "blocked":
        sys.stderr.write("terminal is blocked\\n")
        sys.exit(9)
    print(json.dumps({"sent": True}))
elif cmd == "kill":
    if os.environ.get("TEST_HC_FAIL_KILL") == "1":
        sys.stderr.write("kill failed\\n")
        sys.exit(8)
    addr = args[1]
    if addr in terms:
        terms[addr]["state"] = "finished"
        terms_path.write_text(json.dumps(terms), encoding="utf-8")
    print(json.dumps({"ok": True}))
elif cmd == "rm":
    addr = args[1]
    if addr in terms:
        terms[addr]["state"] = "finished"
        terms_path.write_text(json.dumps(terms), encoding="utf-8")
    print(json.dumps({"ok": True}))
else:
    print(json.dumps({"ok": True}))
""",
            encoding="utf-8",
        )
        os.chmod(self.fake_hc, 0o755)

        self.repo = self.root / "demo-repo"
        self.repo.mkdir()
        subprocess.run(["git", "init", "-q"], cwd=self.repo, check=True)
        subprocess.run(["git", "config", "user.email", "test@example.com"], cwd=self.repo, check=True)
        subprocess.run(["git", "config", "user.name", "Swarm Test"], cwd=self.repo, check=True)
        (self.repo / "README.md").write_text("# Demo\n", encoding="utf-8")
        subprocess.run(["git", "add", "README.md"], cwd=self.repo, check=True)
        subprocess.run(["git", "commit", "-q", "-m", "initial"], cwd=self.repo, check=True)

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def _write_terms(self) -> None:
        self.mock_terms_file.write_text(json.dumps(self.mock_terms), encoding="utf-8")

    def _hc_calls(self) -> list[list[str]]:
        if not self.hc_log.exists():
            return []
        return [json.loads(line) for line in self.hc_log.read_text(encoding="utf-8").splitlines() if line.strip()]

    def _load_terms(self) -> dict[str, dict]:
        self.mock_terms = json.loads(self.mock_terms_file.read_text(encoding="utf-8"))
        return self.mock_terms

    def _set_term(self, address: str, **updates) -> dict:
        terms = self._load_terms()
        terms.setdefault(address, {"address": address, "state": "live"}).update(updates)
        self._write_terms()
        return terms[address]

    def _import_swarm(self):
        spec = importlib.util.spec_from_file_location("office_swarm_core", SWARM_SCRIPT)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod

    def test_remembered_engine_rechecked_before_swarm_side_effects(self) -> None:
        core = self._import_swarm()
        parser = core.build_parser()
        # Mimic detection during render followed by an uninstall before submit.
        bin_dir = self.root / "bin"
        bin_dir.mkdir()
        executable = bin_dir / "pi"
        executable.write_text("#!/bin/sh\nexit 0\n")
        executable.chmod(0o755)
        with mock.patch.object(core, "augmented_path", return_value=str(bin_dir)):
            self.assertTrue(next(a for a in core.installed_agents() if a["key"] == "pi")["installed"])
            executable.unlink()
            with mock.patch.object(core, "connect_db", side_effect=AssertionError("unexpected state change")):
                for command, extra in [
                    ("init", ["--cwd", str(self.repo), "--coordinator-agent", "codex"]),
                    ("add", ["--swarm", "sw-test", "--name", "worker", "--agent", "pi"]),
                ]:
                    args = parser.parse_args([command, *extra, "--require-installed"])
                    with self.assertRaises(core.SwarmError) as raised:
                        getattr(core, f"cmd_{command}")(args)
                    self.assertEqual(raised.exception.code, "engine_not_installed")
        self.assertFalse(self._hc_calls())

    def _member_db(self, swarm_id: str, name: str) -> dict:
        conn = sqlite3.connect(str(self.swarm_home / "swarm.sqlite3"))
        conn.row_factory = sqlite3.Row
        try:
            return dict(conn.execute(
                "SELECT * FROM members WHERE swarm_id = ? AND name = ?", (swarm_id, name)
            ).fetchone())
        finally:
            conn.close()

    def _exec_db(self, sql: str, params: tuple = ()) -> None:
        conn = sqlite3.connect(str(self.swarm_home / "swarm.sqlite3"))
        try:
            conn.execute(sql, params)
            conn.commit()
        finally:
            conn.close()

    def cli_env(self, env_extra: dict[str, str] | None = None) -> dict[str, str]:
        env = dict(os.environ)
        env.update({
            "HERDR_SWARM_HOME": str(self.swarm_home),
            "HERDR_APP_HOME": str(self.app_home),
            "HERDR_SWARM_HC": str(self.fake_hc),
            "HERDR_SWARM_NO_DAEMON": "1",
            "TEST_HC_LOG": str(self.hc_log),
            "TEST_HC_TERMS": str(self.mock_terms_file),
        })
        env.pop("HC_TERMINAL_ID", None)
        if env_extra:
            env.update(env_extra)
        return env

    def run_cli(self, *args: str, env_extra: dict[str, str] | None = None, expect_ok: bool = True):
        proc = subprocess.run(
            [sys.executable, str(SWARM_SCRIPT), *args],
            capture_output=True,
            text=True,
            env=self.cli_env(env_extra),
        )
        if "--text" in args:
            return proc
        payload = json.loads(proc.stdout)
        if expect_ok:
            self.assertEqual(proc.returncode, 0, msg=proc.stdout + proc.stderr)
            self.assertTrue(payload["ok"], msg=payload)
            return payload["data"]
        self.assertNotEqual(proc.returncode, 0)
        self.assertFalse(payload["ok"])
        return payload["error"]

    def test_heterogeneous_agents_board_routing_and_blocked_gate_safety(self) -> None:
        # 1. Initialize swarm binding t10 as @coordinator
        init = self.run_cli(
            "init",
            "--bind-self",
            "--space",
            "sp-test",
            "--cwd",
            str(self.repo),
            "--title",
            "API Refactor",
            "--goal",
            "Refactor auth and verify with heterogeneous agents",
            env_extra={"HC_TERMINAL_ID": "t10"},
        )
        swarm_id = init["swarm"]["swarm_id"]
        self.assertEqual(init["swarm"]["coordinator_address"], "t10")
        self.assertEqual(os.stat(self.swarm_home).st_mode & 0o777, 0o700)
        self.assertEqual(os.stat(self.swarm_home / "swarm.sqlite3").st_mode & 0o777, 0o600)

        # 2. Spawn heterogeneous workers: Pi (positional), Antigravity/agy (-i flag), Codex (--no-daemon), sharded fix-1..2
        add_pi = self.run_cli(
            "add",
            "--swarm",
            swarm_id,
            "--name",
            "auth",
            "--agent",
            "pi",
            "--brief",
            "Implement auth handler and report to @verifier.",
        )
        t_auth = add_pi["added"][0]["terminal_address"]

        add_agy = self.run_cli(
            "add",
            "--swarm",
            swarm_id,
            "--name",
            "verifier",
            "--role",
            "verifier",
            "--agent",
            "agy",
            "--model",
            "gemini-2.5-pro",
            "--brief",
            "Verify diffs and report to @coordinator.",
        )
        t_ver = add_agy["added"][0]["terminal_address"]

        add_shards = self.run_cli(
            "add",
            "--swarm",
            swarm_id,
            "--name",
            "fix",
            "--agent",
            "codex",
            "--n",
            "2",
            "--brief",
            "Fix package tests.",
        )
        self.assertEqual([m["name"] for m in add_shards["added"]], ["fix-1", "fix-2"])

        # Verify CLI flags used when launching agy (-i) and codex (--no-daemon)
        run_calls = [c for c in self._hc_calls() if c and c[0] == "run"]
        agy_call = next(c for c in run_calls if "herdr.swarm.member=verifier" in c)
        sep = agy_call.index("--")
        agy_argv = agy_call[sep + 1 :]
        self.assertEqual(Path(agy_argv[0]).name, "agy")
        self.assertIn("--model", agy_argv)
        self.assertIn("-i", agy_argv)

        codex_call = next(c for c in run_calls if "herdr.swarm.member=fix-1" in c)
        codex_argv = codex_call[codex_call.index("--") + 1 :]
        self.assertEqual(Path(codex_argv[0]).name, "codex")
        self.assertIn("--no-daemon", codex_argv)
        # Each member carries its brief as office.task: the line under its desk in the Office panel
        self.assertIn("office.task=Fix package tests.", codex_call[: codex_call.index("--")])

        # 3. @auth posts to @verifier while @verifier is still "working" -> queued, NOT sent yet
        self.mock_terms = json.loads(self.mock_terms_file.read_text(encoding="utf-8"))
        self.mock_terms[t_ver]["status"] = "working"
        self._write_terms()

        post_res = self.run_cli(
            "post",
            "--body",
            "@verifier Auth tests pass, ready for review!",
            env_extra={"HC_TERMINAL_ID": t_auth},
        )
        self.assertEqual(post_res["post"]["sender"], "auth")
        self.assertEqual(post_res["deliveries"], [])

        snap = self.run_cli("snapshot", "--space", "sp-test")
        ver_member = next(m for m in snap["active"]["members"] if m["name"] == "verifier")
        self.assertEqual(ver_member["unread_mentions"], 1)
        self.assertEqual(ver_member["state"], "working")

        # 4. If @verifier becomes "blocked" (permission gate), dispatcher MUST NOT auto-send!
        self.mock_terms[t_ver]["status"] = "blocked"
        self._write_terms()
        tick_blocked = self.run_cli("tick", "--swarm", swarm_id)
        self.assertEqual(tick_blocked["deliveries"], [])

        # 5. Once @verifier becomes "done" / "idle", tick wakes @verifier automatically and clears unread!
        self.mock_terms[t_ver]["status"] = "done"
        self._write_terms()
        tick_ok = self.run_cli("tick", "--swarm", swarm_id)
        self.assertEqual(len(tick_ok["deliveries"]), 1)
        self.assertEqual(tick_ok["deliveries"][0]["member"], "verifier")

        # 6. Group mention `@fix` expands to both `fix-1` and `fix-2`
        for tid in (add_shards["added"][0]["terminal_address"], add_shards["added"][1]["terminal_address"]):
            self.mock_terms[tid]["status"] = "idle"
        self._write_terms()
        grp_post = self.run_cli(
            "post",
            "--swarm",
            swarm_id,
            "--from",
            "coordinator",
            "--body",
            "@fix Please rebase onto main.",
        )
        delivered_members = sorted(d["member"] for d in grp_post["deliveries"])
        self.assertEqual(delivered_members, ["fix-1", "fix-2"])

    def test_git_worktree_isolation_diff_and_dirty_kill_protection(self) -> None:
        init = self.run_cli("init", "--cwd", str(self.repo), "--title", "Worktree Swarm", "--coordinator-agent", "human")
        swarm_id = init["swarm"]["swarm_id"]

        added = self.run_cli(
            "add",
            "--swarm",
            swarm_id,
            "--name",
            "isolated-worker",
            "--agent",
            "claude",
            "--workspace",
            "worktree",
            "--brief",
            "Edit README in isolated worktree.",
        )
        wt_info = added["added"][0]
        wt_path = Path(wt_info["cwd"])
        self.assertTrue(wt_path.is_dir())
        self.assertNotEqual(wt_path.resolve(), self.repo.resolve())
        self.assertTrue(wt_info["branch"].startswith("swarm/"))

        # Make uncommitted edits in the worker's worktree
        (wt_path / "README.md").write_text("# Demo\nUpdated in isolated worktree\n", encoding="utf-8")
        diff_res = self.run_cli("diff", "--swarm", swarm_id, "--member", "isolated-worker")
        self.assertIn("Updated in isolated worktree", diff_res["diff"])

        # Killing with --cleanup-worktree MUST refuse when dirty without --force
        err = self.run_cli(
            "kill",
            "--swarm",
            swarm_id,
            "--member",
            "isolated-worker",
            "--cleanup-worktree",
            expect_ok=False,
        )
        self.assertEqual(err["code"], "worktree_dirty")
        self.assertTrue(wt_path.exists())

        # Committing the work allows clean removal while keeping the branch in git
        subprocess.run(["git", "add", "README.md"], cwd=wt_path, check=True)
        subprocess.run(["git", "commit", "-q", "-m", "worker commit"], cwd=wt_path, check=True)
        killed = self.run_cli("kill", "--swarm", swarm_id, "--member", "isolated-worker", "--cleanup-worktree")
        self.assertTrue(killed["killed"])
        self.assertTrue(killed["worktree_removed"])
        self.assertFalse(wt_path.exists())

        # Branch commit remains safely in the main repo for @verifier / @coordinator to merge!
        branch_check = subprocess.run(
            ["git", "rev-parse", "--verify", wt_info["branch"]],
            cwd=self.repo,
            capture_output=True,
            text=True,
        )
        self.assertEqual(branch_check.returncode, 0)

    def test_hot_swap_engine_switch_preserves_worktree_and_logs_board(self) -> None:
        init = self.run_cli("init", "--cwd", str(self.repo), "--title", "Switch Test", "--coordinator-agent", "human")
        swarm_id = init["swarm"]["swarm_id"]
        added = self.run_cli(
            "add",
            "--swarm",
            swarm_id,
            "--name",
            "backend",
            "--agent",
            "claude",
            "--workspace",
            "worktree",
            "--brief",
            "Implement rate-limit retry handler.",
        )
        first_info = added["added"][0]
        old_addr = first_info["terminal_address"]
        wt_cwd = first_info["cwd"]
        wt_branch = first_info["branch"]
        (Path(wt_cwd) / "retry.py").write_text("RETRY = True\n", encoding="utf-8")

        switched = self.run_cli(
            "switch",
            "--swarm",
            swarm_id,
            "--member",
            "backend",
            "--agent",
            "agy",
            "--model",
            "gemini-2.5-pro",
        )
        self.assertTrue(switched["switched"])
        self.assertEqual(switched["agent"], "antigravity")
        self.assertNotEqual(switched["terminal_address"], old_addr)
        # The new engine's desk keeps the member's own task, not the switch instructions
        switch_call = [c for c in self._hc_calls() if c and c[0] == "run" and "herdr.swarm.member=backend" in c][-1]
        self.assertIn("office.task=Implement rate-limit retry handler.", switch_call[: switch_call.index("--")])

        # Old terminal was terminated; new terminal runs agy in the exact same worktree with uncommitted file intact
        terms = json.loads(self.mock_terms_file.read_text(encoding="utf-8"))
        self.assertEqual(terms[old_addr]["state"], "finished")
        self.assertTrue((Path(wt_cwd) / "retry.py").is_file())

        snap = self.run_cli("snapshot", "--swarm", swarm_id)
        backend = next(m for m in snap["active"]["members"] if m["name"] == "backend")
        self.assertEqual(backend["agent_key"], "antigravity")
        self.assertEqual(backend["cwd"], wt_cwd)
        self.assertEqual(backend["branch"], wt_branch)
        self.assertTrue(any("Switched @backend engine" in p["body"] for p in snap["active"]["posts"]))
        # Switch MUST have auto-captured uncommitted worktree checkpoint into handoffs/backend.md
        ho_file = Path(wt_cwd) / ".office-swarm/handoffs/backend.md"
        self.assertTrue(ho_file.is_file())
        ho_text = ho_file.read_text(encoding="utf-8")
        self.assertIn("Auto-Captured Engine Switch Snapshot", ho_text)
        self.assertIn("retry.py", ho_text)

    def test_worktree_doc_handoffs_git_exclude_threads_and_tasks(self) -> None:
        init = self.run_cli(
            "init",
            "--cwd",
            str(self.repo),
            "--title",
            "Enterprise Architecture",
            "--goal",
            "Build isolated modules and pass final release verification gate.",
            "--coordinator-agent",
            "human",
        )
        swarm_id = init["swarm"]["swarm_id"]

        # 1. .office-swarm/ mirrored into repo while keeping git status 100% clean via .git/info/exclude
        self.assertTrue((self.repo / ".office-swarm/INDEX.md").is_file())
        self.assertTrue((self.repo / ".office-swarm/CONTEXT.md").is_file())
        self.assertTrue((self.repo / ".office-swarm/DECISIONS.md").is_file())
        st = subprocess.run(["git", "status", "--porcelain"], cwd=self.repo, capture_output=True, text=True, check=True)
        self.assertEqual(st.stdout.strip(), "", msg=f"git status polluted: {st.stdout}")

        # 2. Update shared CONTEXT.md and DECISIONS.md via CLI
        self.run_cli(
            "context",
            "--swarm",
            swarm_id,
            "--append",
            "## Shared Contracts\n- All API handlers return JSON envelope `{ok, data}`.",
            "--decision",
            "Use token bucket limiter in src/rate_limit.py",
        )

        # 3. Spawn worktree worker & verifier assigned to explicit Overview/Hive threads
        w_add = self.run_cli(
            "add",
            "--swarm",
            swarm_id,
            "--name",
            "e2e-runner",
            "--agent",
            "pi",
            "--workspace",
            "worktree",
            "--thread",
            "E2E scenarios & packaging",
            "--thread-desc",
            "Prove E2E scenarios A-D and package deliverables.",
            "--brief",
            "Implement E2E harness and report to @verifier.",
        )
        wt_cwd = Path(w_add["added"][0]["cwd"])
        self.run_cli(
            "add",
            "--swarm",
            swarm_id,
            "--name",
            "verifier",
            "--role",
            "verifier",
            "--agent",
            "agy",
            "--workspace",
            "inherit",
            "--thread",
            "Final release verification gate",
            "--brief",
            "Inspect handoffs and post [verified] sign-off to @coordinator.",
        )

        # Verify shared CONTEXT.md & DECISIONS.md were mirrored cleanly into the isolated worktree
        self.assertIn("token bucket limiter", (wt_cwd / ".office-swarm/DECISIONS.md").read_text(encoding="utf-8"))
        self.assertIn("JSON envelope", (wt_cwd / ".office-swarm/CONTEXT.md").read_text(encoding="utf-8"))
        wt_st = subprocess.run(["git", "status", "--porcelain"], cwd=wt_cwd, capture_output=True, text=True, check=True)
        self.assertEqual(wt_st.stdout.strip(), "", msg=f"worktree git status polluted: {wt_st.stdout}")

        # 4. Worker edits handoff doc directly inside its worktree AND appends via CLI -> harvested back to main repo!
        wt_ho = wt_cwd / ".office-swarm/handoffs/e2e-runner.md"
        self.assertTrue(wt_ho.is_file())
        wt_ho.write_text(wt_ho.read_text(encoding="utf-8") + "\n## Direct Edit\n- Scenario A-D passing.\n", encoding="utf-8")
        # Bump mtime slightly so harvest detects direct worktree edit deterministically
        os.utime(wt_ho, (wt_ho.stat().st_atime + 2, wt_ho.stat().st_mtime + 2))

        self.run_cli(
            "handoff",
            "--swarm",
            swarm_id,
            "--member",
            "e2e-runner",
            "--done",
            "E2E A-D implemented",
            "--next",
            "Await @verifier review",
        )
        main_ho = (self.repo / ".office-swarm/handoffs/e2e-runner.md").read_text(encoding="utf-8")
        self.assertIn("Scenario A-D passing", main_ho)
        self.assertIn("E2E A-D implemented", main_ho)

        # 5. Track tasks & completion, then verify snapshot threads/tasks/docs payload
        self.run_cli(
            "task",
            "--swarm",
            swarm_id,
            "--id",
            "t-e2e",
            "--title",
            "Prove E2E A-D",
            "--thread",
            "E2E scenarios & packaging",
            "--member",
            "e2e-runner",
            "--status",
            "done",
        )
        self.run_cli(
            "post",
            "--swarm",
            swarm_id,
            "--from",
            "verifier",
            "--body",
            "@coordinator [verified] All 7 release checks passed cleanly.",
        )

        snap = self.run_cli("snapshot", "--swarm", swarm_id)
        detail = snap["active"]
        self.assertEqual(detail["task_summary"]["done"], 2)
        self.assertEqual(detail["task_summary"]["total"], 2)
        thread_titles = [t["title"] for t in detail["threads"]]
        self.assertIn("E2E scenarios & packaging", thread_titles)
        self.assertIn("Final release verification gate", thread_titles)
        self.assertTrue(any(h["member"] == "e2e-runner" for h in detail["docs"]["handoffs"]))

    def _new_swarm(self, title: str) -> str:
        init = self.run_cli("init", "--cwd", str(self.repo), "--title", title, "--coordinator-agent", "human")
        return init["swarm"]["swarm_id"]

    def _add(self, swarm_id: str, name: str, agent: str = "claude", workspace: str = "inherit", **kwargs):
        return self.run_cli(
            "add", "--swarm", swarm_id, "--name", name, "--agent", agent, "--workspace", workspace,
            "--brief", f"Work on the {name} slice.", **kwargs,
        )

    def test_concurrent_posts_get_unique_contiguous_seqs(self) -> None:
        swarm_id = self._new_swarm("Concurrent Board")
        self._add(swarm_id, "auth")
        procs = [
            subprocess.Popen(
                [sys.executable, str(SWARM_SCRIPT), "post", "--swarm", swarm_id, "--from", "auth", "--body", f"progress update {i}"],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                env=self.cli_env(),
            )
            for i in range(8)
        ]
        results = [json.loads(p.communicate()[0]) for p in procs]
        self.assertTrue(all(r["ok"] for r in results), msg=[r for r in results if not r["ok"]])
        seqs = sorted(r["data"]["post"]["seq"] for r in results)
        self.assertEqual(seqs, list(range(seqs[0], seqs[0] + 8)))
        board = self.run_cli("snapshot", "--swarm", swarm_id)["active"]["posts"]
        self.assertEqual(sum(1 for p in board if p["body"].startswith("progress update")), 8)

    def test_dispatch_rechecks_terminal_state_right_before_sending(self) -> None:
        swarm_id = self._new_swarm("Approval Gate")
        t_rev = self._add(swarm_id, "reviewer", agent="pi")["added"][0]["terminal_address"]

        # `hc ls` still reports idle, but by the time we are about to send the terminal shows a permission prompt
        self.mock_terms = json.loads(self.mock_terms_file.read_text(encoding="utf-8"))
        self.mock_terms[t_rev]["status"] = "idle"
        self.mock_terms[t_rev]["status_on_get"] = "blocked"
        self._write_terms()
        post = self.run_cli("post", "--swarm", swarm_id, "--from", "user", "--body", "@reviewer please review the diff")
        self.assertEqual(post["deliveries"], [])
        self.assertFalse(any(c[:2] == ["send", t_rev] for c in self._hc_calls()))

        # The mention stays queued and is delivered once the prompt is resolved
        del self.mock_terms[t_rev]["status_on_get"]
        self._write_terms()
        tick = self.run_cli("tick", "--swarm", swarm_id)
        self.assertEqual([d["member"] for d in tick["deliveries"]], ["reviewer"])
        self.assertEqual(sum(1 for c in self._hc_calls() if c[:2] == ["send", t_rev]), 1)
        self.assertEqual(self.run_cli("tick", "--swarm", swarm_id)["deliveries"], [])

    def test_kill_keeps_worktree_unless_cleanup_is_requested(self) -> None:
        swarm_id = self._new_swarm("Retire Members")
        info = self._add(swarm_id, "wip", workspace="worktree")["added"][0]
        wt_path = Path(info["cwd"])
        (wt_path / "draft.txt").write_text("uncommitted work\n", encoding="utf-8")

        # Asking for cleanup of a dirty worktree is refused up front: the member keeps running
        err = self.run_cli("kill", "--swarm", swarm_id, "--member", "wip", "--cleanup-worktree", expect_ok=False)
        self.assertEqual(err["code"], "worktree_dirty")
        terms = json.loads(self.mock_terms_file.read_text(encoding="utf-8"))
        self.assertEqual(terms[info["terminal_address"]]["state"], "live")

        # A plain kill stops the member and leaves its worktree and uncommitted work alone
        killed = self.run_cli("kill", "--swarm", swarm_id, "--member", "wip")
        self.assertTrue(killed["killed"])
        self.assertFalse(killed["worktree_removed"])
        self.assertEqual(killed["worktree_kept"], str(wt_path))
        self.assertEqual((wt_path / "draft.txt").read_text(encoding="utf-8"), "uncommitted work\n")
        terms = json.loads(self.mock_terms_file.read_text(encoding="utf-8"))
        self.assertEqual(terms[info["terminal_address"]]["state"], "finished")

        # The kept worktree of a retired member can be cleaned later; dirty still needs --force
        err = self.run_cli("kill", "--swarm", swarm_id, "--member", "wip", "--cleanup-worktree", expect_ok=False)
        self.assertEqual(err["code"], "worktree_dirty")
        self.assertTrue(wt_path.exists())
        forced = self.run_cli("kill", "--swarm", swarm_id, "--member", "wip", "--cleanup-worktree", "--force")
        self.assertTrue(forced["worktree_removed"])
        self.assertFalse(wt_path.exists())

    def test_worktree_doc_edits_are_merged_and_snapshot_is_read_only(self) -> None:
        swarm_id = self._new_swarm("Shared Decisions")
        wt_a = Path(self._add(swarm_id, "a", workspace="worktree")["added"][0]["cwd"])
        wt_b = Path(self._add(swarm_id, "b", workspace="worktree")["added"][0]["cwd"])
        mirrors = [self.repo / ".office-swarm", wt_a / ".office-swarm", wt_b / ".office-swarm"]

        def append(path: Path, line: str) -> None:
            path.write_text(path.read_text(encoding="utf-8") + line + "\n", encoding="utf-8")

        # Two workers record decisions in their own worktrees between syncs: both must survive everywhere
        append(wt_a / ".office-swarm/DECISIONS.md", "- A: handlers use snake_case")
        append(wt_b / ".office-swarm/DECISIONS.md", "- B: API returns Result<T>")
        self.run_cli("post", "--swarm", swarm_id, "--from", "a", "--body", "@coordinator decisions recorded")
        for mirror in mirrors:
            text = (mirror / "DECISIONS.md").read_text(encoding="utf-8")
            self.assertIn("- A: handlers use snake_case", text, msg=str(mirror))
            self.assertIn("- B: API returns Result<T>", text, msg=str(mirror))

        # A direct worktree edit and a CLI write to the same file are merged as well
        append(wt_b / ".office-swarm/DECISIONS.md", "- B2: paginate with cursors")
        self.run_cli("context", "--swarm", swarm_id, "--decision", "C: errors use problem+json")
        for mirror in mirrors:
            text = (mirror / "DECISIONS.md").read_text(encoding="utf-8")
            for expected in ("- A: handlers use snake_case", "- B: API returns Result<T>", "- B2: paginate with cursors", "C: errors use problem+json"):
                self.assertIn(expected, text, msg=str(mirror))
            self.assertEqual(text.count("- B2: paginate with cursors"), 1)

        # snapshot (polled by the UI) only reads: it neither harvests worktree edits nor rewrites any mirror
        append(wt_a / ".office-swarm/handoffs/a.md", "- Direct note not synced yet")
        before = {p: p.stat().st_mtime_ns for m in mirrors for p in m.rglob("*.md")}
        snap = self.run_cli("snapshot", "--swarm", swarm_id)
        self.assertEqual(before, {p: p.stat().st_mtime_ns for m in mirrors for p in m.rglob("*.md")})
        a_doc = next(h for h in snap["active"]["docs"]["handoffs"] if h["member"] == "a")
        self.assertNotIn("Direct note not synced yet", a_doc["content"])
        self.run_cli("post", "--swarm", swarm_id, "--from", "a", "--body", "@coordinator handoff updated")
        self.assertIn("Direct note not synced yet", (self.repo / ".office-swarm/handoffs/a.md").read_text(encoding="utf-8"))

    def test_spawn_failure_leaves_no_orphans(self) -> None:
        fail_run = {"TEST_HC_FAIL_RUN": "1"}

        # Coordinator fails to start: the half-created swarm is dropped
        err = self.run_cli(
            "init", "--cwd", str(self.repo), "--title", "Doomed", "--goal", "never starts", "--coordinator-agent", "claude",
            env_extra=fail_run, expect_ok=False,
        )
        self.assertEqual(err["code"], "spawn_failed")
        self.assertEqual(self.run_cli("snapshot")["swarms"], [])

        # Worker fails to start: it stays on the roster as Stopped (worktree, brief and handoff intact) and can be revived
        swarm_id = self._new_swarm("Flaky Spawn")
        err = self._add(swarm_id, "flaky", agent="codex", workspace="worktree", env_extra=fail_run, expect_ok=False)
        self.assertEqual(err["code"], "spawn_failed")
        flaky = next(m for m in self.run_cli("snapshot", "--swarm", swarm_id)["active"]["members"] if m["name"] == "flaky")
        self.assertEqual((flaky["lifecycle"], flaky["state"], flaky["terminal_address"]), ("stopped", "stopped", None))
        self.assertTrue(Path(flaky["cwd"]).is_dir())
        self.assertTrue((Path(flaky["cwd"]) / ".office-swarm/handoffs/flaky.md").is_file())

        revived = self.run_cli("revive", "--swarm", swarm_id, "--member", "flaky")
        self.assertTrue(revived["revived"])
        flaky = next(m for m in self.run_cli("snapshot", "--swarm", swarm_id)["active"]["members"] if m["name"] == "flaky")
        self.assertEqual(flaky["lifecycle"], "active")
        self.assertEqual(flaky["terminal_address"], revived["terminal_address"])

    def test_post_reports_delivery_errors_and_retries_when_terminal_idle(self) -> None:
        swarm_id = self._new_swarm("Send Failures")
        t_rev = self._add(swarm_id, "reviewer", agent="pi")["added"][0]["terminal_address"]
        self._set_term(t_rev, status="idle")
        before = self._member_db(swarm_id, "reviewer")
        res = self.run_cli(
            "post", "--swarm", swarm_id, "--from", "user", "--body", "@reviewer please check",
            env_extra={"TEST_HC_FAIL_SEND": "1"},
        )
        self.assertEqual(res["deliveries"], [])
        self.assertEqual([e["member"] for e in res["delivery_errors"]], ["reviewer"])
        row = self._member_db(swarm_id, "reviewer")
        self.assertEqual(row["last_delivery_seq"], before["last_delivery_seq"])
        self.assertEqual(row["last_delivery_at"], before["last_delivery_at"])
        self.assertIn("send failed", row["delivery_error"])
        retry = self.run_cli("tick", "--swarm", swarm_id)
        self.assertEqual([d["member"] for d in retry["deliveries"]], ["reviewer"])
        self.assertEqual(retry["delivery_errors"], [])
        self.assertEqual(self.run_cli("tick", "--swarm", swarm_id)["deliveries"], [])
        row = self._member_db(swarm_id, "reviewer")
        self.assertEqual(row["delivery_error"], "")
        self.assertEqual(row["last_read_seq"], res["post"]["seq"])

    def test_hc_errors_degrade_outside_spawn_and_release_claim(self) -> None:
        swarm_id = self._new_swarm("HC Outage")
        t_rev = self._add(swarm_id, "reviewer", agent="pi")["added"][0]["terminal_address"]
        self._set_term(t_rev, status="working")
        self.run_cli("post", "--swarm", swarm_id, "--from", "user", "--body", "@reviewer queued")
        before = self._member_db(swarm_id, "reviewer")
        mod = self._import_swarm()
        with mock.patch.dict(os.environ, self.cli_env(), clear=False):
            with mock.patch.object(mod, "run_hc", side_effect=mod.SwarmError("hc command timed out: ls", "hc_timeout")):
                self.assertEqual(mod.list_hc_terminals(), {})
                self.assertIsNone(mod.get_hc_terminal("t10"))
            with mod.connect_db() as conn:
                live_map = {t_rev: {"address": t_rev, "state": "live", "status": "idle"}}
                with mock.patch.object(mod, "get_hc_terminal", return_value={"address": t_rev, "state": "live", "status": "idle"}):
                    with mock.patch.object(mod, "run_hc", side_effect=mod.SwarmError("hc command timed out: send", "hc_timeout")):
                        deliveries, errors = mod.dispatch_unread_for_swarm(conn, swarm_id, live_map)
        self.assertEqual(deliveries, [])
        self.assertEqual(errors[0]["member"], "reviewer")
        self.assertIn("timed out", errors[0]["error"])
        after = self._member_db(swarm_id, "reviewer")
        self.assertEqual(after["last_delivery_seq"], before["last_delivery_seq"])
        self.assertEqual(after["last_delivery_at"], before["last_delivery_at"])
        self.assertIn("timed out", after["delivery_error"])

    def test_daemon_survives_dispatch_exception_iteration(self) -> None:
        self._new_swarm("Daemon Resilience")
        mod = self._import_swarm()
        with mock.patch.dict(os.environ, self.cli_env(), clear=False):
            with mock.patch.object(
                mod, "dispatch_unread_for_swarm",
                side_effect=[mod.SwarmError("boom", "internal"), ([], [])],
            ) as dispatch:
                with mock.patch.object(mod.time, "sleep", return_value=None):
                    result = mod.cmd_daemon(argparse.Namespace(interval=1.0, max_idle=0.000001))
        self.assertEqual(result["reason"], "drained")
        self.assertEqual(dispatch.call_count, 2)

    def test_bound_coordinator_goal_wake_and_title_only_wake(self) -> None:
        self._set_term("t10", status="working")
        init = self.run_cli(
            "init", "--coordinator-address", "t10", "--space", "sp-bound",
            "--cwd", str(self.repo), "--title", "Bound Goal", "--goal", "Ship the goal",
        )
        swarm_id = init["swarm"]["swarm_id"]
        self.assertEqual(init["swarm"]["coordinator_address"], "t10")
        snap = self.run_cli("snapshot", "--swarm", swarm_id)
        coord = next(m for m in snap["active"]["members"] if m["name"] == "coordinator")
        self.assertEqual(coord["unread_mentions"], 1)
        self.assertEqual(snap["active"]["posts"][0]["seq"], 1)
        self.assertEqual(snap["active"]["posts"][0]["sender"], "user")
        self._set_term("t10", status="idle")
        tick = self.run_cli("tick", "--swarm", swarm_id)
        self.assertEqual([d["member"] for d in tick["deliveries"]], ["coordinator"])
        self.assertEqual(tick["deliveries"][0]["terminal"], "t10")
        sends = [c for c in self._hc_calls() if c[:2] == ["send", "t10"]]
        self.assertEqual(len(sends), 1)
        self.assertIn("Ship the goal", sends[0][2])

        self._set_term("t10", status="working")
        init2 = self.run_cli(
            "init", "--coordinator-address", "t10", "--cwd", str(self.repo), "--title", "Bound Title",
        )
        sid2 = init2["swarm"]["swarm_id"]
        post = self.run_cli("post", "--swarm", sid2, "--from", "user", "--body", "@coordinator pick up the work")
        self.assertEqual(post["post"]["seq"], 1)
        self.assertEqual(post["deliveries"], [])
        self._set_term("t10", status="idle")
        tick2 = self.run_cli("tick", "--swarm", sid2)
        self.assertEqual([d["member"] for d in tick2["deliveries"]], ["coordinator"])

    def test_bind_self_coordinator_never_self_wakes(self) -> None:
        init = self.run_cli(
            "init", "--bind-self", "--cwd", str(self.repo), "--title", "Self Bound", "--goal", "Work locally",
            env_extra={"HC_TERMINAL_ID": "t10"},
        )
        swarm_id = init["swarm"]["swarm_id"]
        self.assertEqual(init["swarm"]["coordinator_address"], "t10")
        self.assertEqual(self.run_cli("tick", "--swarm", swarm_id)["deliveries"], [])
        self.assertFalse(any(c[:2] == ["send", "t10"] for c in self._hc_calls()))
        snap = self.run_cli("snapshot", "--swarm", swarm_id)
        coord = next(m for m in snap["active"]["members"] if m["name"] == "coordinator")
        self.assertEqual(coord["unread_mentions"], 0)

    def test_send_mode_bootstrap_on_add_switch_and_revive(self) -> None:
        swarm_id = self._new_swarm("Send Bootstrap")
        add_gem = self.run_cli(
            "add", "--swarm", swarm_id, "--name", "gem-worker", "--agent", "gemini",
            "--workspace", "inherit", "--brief", "Verify gemini bootstrap.",
        )
        g_addr = add_gem["added"][0]["terminal_address"]
        self._set_term(g_addr, status="idle")
        tick = self.run_cli("tick", "--swarm", swarm_id)
        self.assertEqual([d["member"] for d in tick["deliveries"]], ["gem-worker"])
        sends = [c for c in self._hc_calls() if c[:2] == ["send", g_addr]]
        self.assertEqual(len(sends), 1)
        self.assertIn("Identity: @gem-worker", sends[0][2])
        self.assertIn("Role Instructions", sends[0][2])
        self.assertIn("Verify gemini bootstrap.", sends[0][2])
        self.assertEqual(self.run_cli("tick", "--swarm", swarm_id)["deliveries"], [])
        self.assertFalse((self.swarm_home / "swarms" / swarm_id / "briefs" / "gem-worker.md").exists())

        inline_addrs = []
        for name, agent in (("pi-w", "pi"), ("agy-w", "agy"), ("codex-w", "codex")):
            added = self.run_cli(
                "add", "--swarm", swarm_id, "--name", name, "--agent", agent,
                "--workspace", "inherit", "--brief", f"Work on {name}.",
            )
            addr = added["added"][0]["terminal_address"]
            inline_addrs.append(addr)
            self._set_term(addr, status="idle")
            self.assertFalse((self.swarm_home / "swarms" / swarm_id / "briefs" / f"{name}.md").exists())
        tick_inline = self.run_cli("tick", "--swarm", swarm_id)
        self.assertEqual(tick_inline["deliveries"], [])
        for addr in inline_addrs:
            self.assertFalse(any(c[:2] == ["send", addr] for c in self._hc_calls()))

        old_sw = self._add(swarm_id, "sw", agent="claude")["added"][0]["terminal_address"]
        switched = self.run_cli("switch", "--swarm", swarm_id, "--member", "sw", "--agent", "gemini")
        new_addr = switched["terminal_address"]
        self.assertNotEqual(new_addr, old_sw)
        self._set_term(new_addr, status="idle")
        tick_sw = self.run_cli("tick", "--swarm", swarm_id)
        self.assertEqual([d["member"] for d in tick_sw["deliveries"]], ["sw"])
        sw_sends = [c for c in self._hc_calls() if c[:2] == ["send", new_addr]]
        self.assertEqual(len(sw_sends), 1)
        self.assertIn("Engine Switched", sw_sends[0][2])
        self.assertEqual(self.run_cli("tick", "--swarm", swarm_id)["deliveries"], [])

        err = self.run_cli(
            "add", "--swarm", swarm_id, "--name", "stopped-gem", "--agent", "gemini",
            "--workspace", "inherit", "--brief", "Revive me.",
            env_extra={"TEST_HC_FAIL_RUN": "1"}, expect_ok=False,
        )
        self.assertEqual(err["code"], "spawn_failed")
        revived = self.run_cli("revive", "--swarm", swarm_id, "--member", "stopped-gem")
        r_addr = revived["terminal_address"]
        self._set_term(r_addr, status="idle")
        tick_rev = self.run_cli("tick", "--swarm", swarm_id)
        self.assertEqual([d["member"] for d in tick_rev["deliveries"]], ["stopped-gem"])
        rev_sends = [c for c in self._hc_calls() if c[:2] == ["send", r_addr]]
        self.assertEqual(len(rev_sends), 1)
        self.assertIn("Revived session", rev_sends[0][2])
        self.assertEqual(self.run_cli("tick", "--swarm", swarm_id)["deliveries"], [])

    def test_identity_role_and_workers_json_enforcement(self) -> None:
        swarm_id = self._new_swarm("Roles")
        w1 = self._add(swarm_id, "w1", agent="claude")["added"][0]["terminal_address"]
        self._add(swarm_id, "w2", agent="claude")

        err = self.run_cli(
            "post", "--swarm", swarm_id, "--from", "coordinator", "--body", "spoof",
            env_extra={"HC_TERMINAL_ID": w1}, expect_ok=False,
        )
        self.assertEqual(err["code"], "identity_mismatch")
        err = self.run_cli(
            "post", "--swarm", swarm_id, "--from", "user", "--body", "spoof",
            env_extra={"HC_TERMINAL_ID": w1}, expect_ok=False,
        )
        self.assertEqual(err["code"], "identity_mismatch")
        for args in (
            ("add", "--swarm", swarm_id, "--name", "w3", "--agent", "claude", "--brief", "x"),
            ("kill", "--swarm", swarm_id, "--member", "w2"),
            ("close", "--swarm", swarm_id),
            ("complete", "--swarm", swarm_id),
            ("switch", "--swarm", swarm_id, "--member", "w2", "--agent", "codex"),
            ("context", "--swarm", swarm_id, "--set", "hijack"),
            ("context", "--swarm", swarm_id, "--file", str(self.repo / "README.md")),
        ):
            err = self.run_cli(*args, env_extra={"HC_TERMINAL_ID": w1}, expect_ok=False)
            self.assertEqual(err["code"], "forbidden", msg=args)
        self.assertEqual(
            self.run_cli("post", "--swarm", swarm_id, "--body", "self update", env_extra={"HC_TERMINAL_ID": w1})["post"]["sender"],
            "w1",
        )
        self.run_cli("handoff", "--swarm", swarm_id, "--member", "w1", "--done", "self", env_extra={"HC_TERMINAL_ID": w1})
        err = self.run_cli(
            "handoff", "--swarm", swarm_id, "--member", "w2", "--done", "other",
            env_extra={"HC_TERMINAL_ID": w1}, expect_ok=False,
        )
        self.assertEqual(err["code"], "forbidden")
        self.run_cli(
            "task", "--swarm", swarm_id, "--id", "t-w1", "--title", "mine", "--member", "w1",
            "--status", "in_progress", env_extra={"HC_TERMINAL_ID": w1},
        )
        err = self.run_cli(
            "task", "--swarm", swarm_id, "--id", "t-w2", "--title", "other", "--member", "w2",
            "--status", "in_progress", env_extra={"HC_TERMINAL_ID": w1}, expect_ok=False,
        )
        self.assertEqual(err["code"], "forbidden")
        self.run_cli(
            "context", "--swarm", swarm_id, "--append", "worker note", "--decision", "worker decision",
            env_extra={"HC_TERMINAL_ID": w1},
        )
        err = self.run_cli(
            "post", "--swarm", swarm_id, "--kind", "done", "--body", "done claim",
            env_extra={"HC_TERMINAL_ID": w1}, expect_ok=False,
        )
        self.assertEqual(err["code"], "forbidden")
        err = self.run_cli(
            "task", "--swarm", swarm_id, "--id", "t-x", "--title", "x", "--member", "ghost",
            env_extra={"HC_TERMINAL_ID": w1}, expect_ok=False,
        )
        self.assertEqual(err["code"], "not_found")

        lead = self.run_cli(
            "add", "--swarm", swarm_id, "--name", "lead", "--role", "coordinator",
            "--agent", "claude", "--brief", "Coordinate.",
        )["added"][0]["terminal_address"]
        ok_add = self.run_cli(
            "add", "--swarm", swarm_id, "--name", "w3", "--agent", "claude", "--brief", "As lead.",
            env_extra={"HC_TERMINAL_ID": lead},
        )
        self.assertEqual(ok_add["added"][0]["name"], "w3")

        bad = self.run_cli(
            "init", "--cwd", str(self.repo), "--title", "Bad Worker JSON", "--coordinator-agent", "human",
            "--workers-json", json.dumps([{"name": "bad", "agent": "claude", "role": "boss", "brief": "x"}]),
        )
        self.assertEqual([(e["name"], e["code"]) for e in bad["worker_errors"]], [("bad", "invalid_role")])
        snap = self.run_cli("snapshot", "--swarm", bad["swarm"]["swarm_id"])
        self.assertFalse(any(m["name"] == "bad" for m in snap["active"]["members"]))

    def test_member_cap_checked_before_spawning(self) -> None:
        swarm_id = self._new_swarm("Capped")
        self.run_cli(
            "add", "--swarm", swarm_id, "--name", "bulk", "--agent", "claude",
            "--n", "16", "--brief", "Bulk slice.",
        )
        before_runs = len([c for c in self._hc_calls() if c and c[0] == "run"])
        err = self.run_cli(
            "add", "--swarm", swarm_id, "--name", "over", "--agent", "claude",
            "--n", "9", "--brief", "Too many.", expect_ok=False,
        )
        self.assertEqual(err["code"], "member_limit")
        after_runs = len([c for c in self._hc_calls() if c and c[0] == "run"])
        self.assertEqual(after_runs, before_runs)
        members = self.run_cli("snapshot", "--swarm", swarm_id)["active"]["members"]
        self.assertEqual(len([m for m in members if m["lifecycle"] != "killed"]), 17)

    def test_lifecycle_guards_and_switch_failures(self) -> None:
        swarm_id = self._new_swarm("Lifecycle")
        w = self._add(swarm_id, "w", agent="claude")["added"][0]
        err = self.run_cli("revive", "--swarm", swarm_id, "--member", "w", expect_ok=False)
        self.assertEqual(err["code"], "member_active")
        terms = self._load_terms()
        terms[w["terminal_address"]]["state"] = "finished"
        self._write_terms()
        revived = self.run_cli("revive", "--swarm", swarm_id, "--member", "w")
        self.assertTrue(revived["revived"])
        self.assertNotEqual(revived["terminal_address"], w["terminal_address"])

        err = self.run_cli(
            "switch", "--swarm", swarm_id, "--member", "w", "--agent", "codex",
            env_extra={"TEST_HC_FAIL_KILL": "1"}, expect_ok=False,
        )
        self.assertEqual(err["code"], "kill_failed")
        terms = self._load_terms()
        self.assertEqual(terms[revived["terminal_address"]]["state"], "live")
        member = next(m for m in self.run_cli("snapshot", "--swarm", swarm_id)["active"]["members"] if m["name"] == "w")
        self.assertEqual(
            (member["agent_key"], member["lifecycle"], member["terminal_address"]),
            ("claude", "active", revived["terminal_address"]),
        )

        err = self.run_cli(
            "switch", "--swarm", swarm_id, "--member", "w", "--agent", "codex",
            env_extra={"TEST_HC_FAIL_RUN": "1"}, expect_ok=False,
        )
        self.assertEqual(err["code"], "spawn_failed")
        terms = self._load_terms()
        self.assertEqual(terms[revived["terminal_address"]]["state"], "finished")
        member = next(m for m in self.run_cli("snapshot", "--swarm", swarm_id)["active"]["members"] if m["name"] == "w")
        self.assertEqual((member["lifecycle"], member["terminal_address"]), ("stopped", None))
        self.assertTrue(member["delivery_error"])

        cinit = self.run_cli(
            "init", "--cwd", str(self.repo), "--title", "Coord Switch", "--coordinator-agent", "claude",
        )
        cid = cinit["swarm"]["swarm_id"]
        self.assertTrue(cinit["swarm"]["coordinator_address"])
        coord_addr = cinit["swarm"]["coordinator_address"]
        err = self.run_cli(
            "switch", "--swarm", cid, "--member", "coordinator", "--agent", "codex",
            env_extra={"HC_TERMINAL_ID": coord_addr}, expect_ok=False,
        )
        self.assertEqual(err["code"], "self_switch")
        coord = next(m for m in self.run_cli("snapshot", "--swarm", cid)["active"]["members"] if m["name"] == "coordinator")
        self.assertEqual((coord["agent_key"], coord["lifecycle"], coord["terminal_address"]), ("claude", "active", coord_addr))
        err = self.run_cli(
            "switch", "--swarm", cid, "--member", "coordinator", "--agent", "codex",
            env_extra={"TEST_HC_FAIL_RUN": "1"}, expect_ok=False,
        )
        self.assertEqual(err["code"], "spawn_failed")
        csnap = self.run_cli("snapshot", "--swarm", cid)["active"]
        self.assertIsNone(csnap["swarm"]["coordinator_address"])
        coord = next(m for m in csnap["members"] if m["name"] == "coordinator")
        self.assertEqual((coord["lifecycle"], coord["terminal_address"]), ("stopped", None))

    def test_kill_and_close_terminal_failures(self) -> None:
        swarm_id = self._new_swarm("Kill Failures")
        info = self._add(swarm_id, "w", workspace="worktree")["added"][0]
        wt = Path(info["cwd"])
        err = self.run_cli(
            "kill", "--swarm", swarm_id, "--member", "w", "--cleanup-worktree",
            env_extra={"TEST_HC_FAIL_KILL": "1"}, expect_ok=False,
        )
        self.assertEqual(err["code"], "kill_failed")
        self.assertTrue(wt.is_dir())
        member = next(m for m in self.run_cli("snapshot", "--swarm", swarm_id)["active"]["members"] if m["name"] == "w")
        self.assertEqual(member["lifecycle"], "active")
        terms = self._load_terms()
        self.assertEqual(terms[info["terminal_address"]]["state"], "live")

        closed = self.run_cli(
            "close", "--swarm", swarm_id, "--kill-workers", env_extra={"TEST_HC_FAIL_KILL": "1"},
        )
        self.assertEqual([e["member"] for e in closed["terminalErrors"]], ["w"])
        self.assertEqual(closed["killedMembers"], [])
        member = next(m for m in self.run_cli("snapshot", "--swarm", swarm_id)["active"]["members"] if m["name"] == "w")
        self.assertEqual(member["lifecycle"], "active")
        self.assertTrue(wt.is_dir())

    def test_completion_inference_and_complete_gate(self) -> None:
        swarm_id = self._new_swarm("Completion Gate")
        self._add(swarm_id, "w", agent="claude", workspace="inherit")
        self.run_cli("post", "--swarm", swarm_id, "--from", "w", "--body", "@coordinator not verified; all tests do not pass")
        self.run_cli("post", "--swarm", swarm_id, "--from", "w", "--body", "@coordinator [verified] self sign-off")
        snap = self.run_cli("snapshot", "--swarm", swarm_id)
        w_task = next(t for t in snap["active"]["tasks"] if t["member"] == "w")
        self.assertNotEqual(w_task["status"], "done")
        self.assertIn(w_task["status"], ("pending", "in_progress", "blocked"))
        err = self.run_cli("complete", "--swarm", swarm_id, expect_ok=False)
        self.assertEqual(err["code"], "tasks_incomplete")
        self.assertIn("@w", err["message"])
        self.assertIn("--force", err["message"])
        err = self.run_cli("set", "--swarm", swarm_id, "--status", "completed", expect_ok=False)
        self.assertEqual(err["code"], "tasks_incomplete")
        self.run_cli(
            "task", "--swarm", swarm_id, "--id", "t-w", "--title", "Worker slice",
            "--member", "w", "--status", "done",
        )
        done = self.run_cli("complete", "--swarm", swarm_id)
        self.assertEqual(done["status"], "completed")
        self.assertEqual(
            done["verification"], {"verifiers": [], "signed_off": False, "unverified_members": []},
        )

        sid2 = self._new_swarm("Verifier Gate")
        self.run_cli("add", "--swarm", sid2, "--name", "w", "--agent", "claude", "--workspace", "inherit", "--brief", "Worker slice.")
        self.run_cli("add", "--swarm", sid2, "--name", "v", "--role", "verifier", "--agent", "claude", "--workspace", "inherit", "--brief", "Verify.")
        self.run_cli("task", "--swarm", sid2, "--id", "t-w", "--title", "Worker", "--member", "w", "--status", "done")
        self.run_cli("task", "--swarm", sid2, "--id", "t-v", "--title", "Verify", "--member", "v", "--status", "done")
        err = self.run_cli("complete", "--swarm", sid2, expect_ok=False)
        self.assertEqual(err["code"], "verification_required")
        forced = self.run_cli("complete", "--swarm", sid2, "--force")
        self.assertEqual(forced["status"], "completed")

        sid3 = self._new_swarm("Signed Off")
        self.run_cli("add", "--swarm", sid3, "--name", "w", "--agent", "claude", "--workspace", "inherit", "--brief", "Worker slice.")
        self.run_cli("add", "--swarm", sid3, "--name", "v", "--role", "verifier", "--agent", "claude", "--workspace", "inherit", "--brief", "Verify.")
        self.run_cli("task", "--swarm", sid3, "--id", "t-w", "--title", "Worker", "--member", "w", "--status", "done")
        self.run_cli("post", "--swarm", sid3, "--from", "v", "--body", "@coordinator [verified] all checks pass")
        signed = self.run_cli("complete", "--swarm", sid3)
        self.assertEqual(signed["verification"]["verifiers"], ["v"])
        self.assertTrue(signed["verification"]["signed_off"])
        self.assertEqual(signed["verification"]["unverified_members"], [])

    def test_reopened_verifier_task_requires_fresh_sign_off(self) -> None:
        sid = self._new_swarm("Reopened Verify")
        self.run_cli("add", "--swarm", sid, "--name", "v", "--role", "verifier", "--agent", "claude", "--no-spawn")
        task = ("task", "--swarm", sid, "--id", "t-v", "--member", "v")
        self.run_cli(*task, "--status", "done")
        self.run_cli("post", "--swarm", sid, "--from", "v", "--body", "@coordinator [verified] initial checks pass")

        for status in ("blocked", "in_progress"):
            self.run_cli(*task, "--status", status)
            snap = self.run_cli("snapshot", "--swarm", sid)
            self.assertEqual(snap["active"]["tasks"][0]["status"], status)
            err = self.run_cli("complete", "--swarm", sid, expect_ok=False)
            self.assertEqual(err["code"], "tasks_incomplete")

        self.run_cli(*task, "--status", "done")
        err = self.run_cli("complete", "--swarm", sid, expect_ok=False)
        self.assertEqual(err["code"], "verification_required")
        self.run_cli("post", "--swarm", sid, "--from", "v", "--body", "@coordinator [verified] reran after reopening")
        done = self.run_cli("complete", "--swarm", sid)
        self.assertTrue(done["verification"]["signed_off"])

    def test_verifier_can_close_task_after_sign_off_and_metadata_edits(self) -> None:
        sid = self._new_swarm("Verify Then Close")
        self.run_cli("add", "--swarm", sid, "--name", "v", "--role", "verifier", "--agent", "claude", "--no-spawn")
        task = ("task", "--swarm", sid, "--id", "t-v", "--member", "v")
        self.run_cli(*task, "--status", "blocked")
        self.run_cli("post", "--swarm", sid, "--from", "v", "--body", "@coordinator [verified] checks pass")
        self.run_cli(*task, "--status", "blocked")
        renamed = self.run_cli(*task, "--title", "Document checks")
        self.assertEqual(renamed["status"], "blocked")
        self.run_cli("set", "--swarm", sid, "--title", "Renamed Swarm")
        self.run_cli(*task, "--status", "done")
        self.assertTrue(self.run_cli("complete", "--swarm", sid)["verification"]["signed_off"])

    def test_worker_changes_invalidate_synthetic_verifier_completion(self) -> None:
        sid = self._new_swarm("Verify After Worker")
        self._add(sid, "w")
        self.run_cli("add", "--swarm", sid, "--name", "v", "--role", "verifier", "--agent", "claude", "--no-spawn")
        task = ("task", "--swarm", sid, "--id", "t-w", "--member", "w")
        sign_off = ("post", "--swarm", sid, "--from", "v", "--body")
        self.run_cli(*task, "--status", "done")
        self.run_cli(*sign_off, "@coordinator [verified] first review")
        self.run_cli(*task, "--status", "in_progress")
        self.run_cli(*sign_off, "@coordinator [verified] review before the worker finished")
        self.run_cli(*task, "--status", "done")
        snap = self.run_cli("snapshot", "--swarm", sid)
        verifier = next(t for t in snap["active"]["tasks"] if t["member"] == "v")
        self.assertEqual(verifier["status"], "pending")
        err = self.run_cli("complete", "--swarm", sid, expect_ok=False)
        self.assertEqual(err["code"], "tasks_incomplete")
        self.run_cli(*sign_off, "@coordinator [verified] reviewed final worker changes")
        self.assertTrue(self.run_cli("complete", "--swarm", sid)["verification"]["signed_off"])

    @unittest.skipIf(sqlite3.sqlite_version_info < (3, 35), "Dropping the new column to simulate an old DB needs SQLite 3.35")
    def test_existing_sign_off_survives_verification_watermark_migration(self) -> None:
        sid = self._new_swarm("Migrate Sign Off")
        self.run_cli("add", "--swarm", sid, "--name", "v", "--role", "verifier", "--agent", "claude", "--no-spawn")
        self.run_cli("post", "--swarm", sid, "--from", "v", "--body", "@coordinator [verified] before upgrade")
        self._exec_db("ALTER TABLE swarms DROP COLUMN verification_after_seq")
        self.assertTrue(self.run_cli("complete", "--swarm", sid)["verification"]["signed_off"])

    def test_latest_verifier_decision_can_withdraw_and_restore_sign_off(self) -> None:
        sid = self._new_swarm("Revised Verification")
        self.run_cli("add", "--swarm", sid, "--name", "v", "--role", "verifier", "--agent", "claude", "--no-spawn")
        review = ("post", "--swarm", sid, "--from", "v", "--body")
        self.run_cli(*review, "@coordinator [verified] first check passes")
        self.run_cli(*review, "@coordinator ordinary followup")
        self.assertEqual(self.run_cli("snapshot", "--swarm", sid)["active"]["tasks"][0]["status"], "done")
        self.run_cli(*review, "@coordinator not [verified]; I found a regression on recheck")
        self.run_cli(*review, "@coordinator further context without a decision")
        self.run_cli(*review, "@coordinator [verified] brief example", "--kind", "brief")
        self.assertEqual(self.run_cli("snapshot", "--swarm", sid)["active"]["tasks"][0]["status"], "pending")
        self.run_cli("task", "--swarm", sid, "--member", "v", "--status", "done")
        err = self.run_cli("complete", "--swarm", sid, expect_ok=False)
        self.assertEqual(err["code"], "verification_required")
        self.run_cli(*review, "@coordinator [verified] regression fixed and rerun")
        self.run_cli(*review, "@coordinator thanks")
        self.assertTrue(self.run_cli("complete", "--swarm", sid)["verification"]["signed_off"])

    def test_verifier_decisions_are_independent(self) -> None:
        sid = self._new_swarm("Multiple Reviews")
        for v in ("v1", "v2"):
            self.run_cli("add", "--swarm", sid, "--name", v, "--role", "verifier", "--agent", "claude", "--no-spawn")
            self.run_cli("task", "--swarm", sid, "--member", v, "--status", "done")
            self.run_cli("post", "--swarm", sid, "--from", v, "--body", "@coordinator [verified] checked")
        self.run_cli("post", "--swarm", sid, "--from", "v1", "--body", "@coordinator not [verified] on recheck")
        self.assertTrue(self.run_cli("complete", "--swarm", sid)["verification"]["signed_off"])

    def test_incomplete_task_hints_distinguish_tracked_and_generated_tasks(self) -> None:
        sid = self._new_swarm("Task Completion Hints")
        self._add(sid, "worker")
        self._add(sid, "docs")
        self.run_cli("task", "--swarm", sid, "--member", "worker", "--id", "auto-worker", "--status", "in_progress")
        err = self.run_cli("complete", "--swarm", sid, expect_ok=False)
        self.assertEqual(err["code"], "tasks_incomplete")
        self.assertIn("--id auto-worker --status done", err["message"])
        self.assertNotIn("--member worker --status done", err["message"])
        self.assertIn("--member docs --status done", err["message"])
        self.run_cli("task", "--swarm", sid, "--id", "auto-worker", "--status", "done")
        self.run_cli("task", "--swarm", sid, "--member", "docs", "--status", "done")
        self.assertEqual(self.run_cli("complete", "--swarm", sid)["status"], "completed")

    def test_diff_includes_commits_truncation_errors_and_inherit(self) -> None:
        swarm_id = self._new_swarm("Diff Audit")
        info = self._add(swarm_id, "worker", agent="claude", workspace="worktree")["added"][0]
        wt = Path(info["cwd"])
        (wt / "committed.txt").write_text("committed change\n", encoding="utf-8")
        subprocess.run(["git", "add", "committed.txt"], cwd=wt, check=True)
        subprocess.run(["git", "commit", "-q", "-m", "worker commit"], cwd=wt, check=True)
        (wt / "README.md").write_text("# Demo\nuncommitted change\n", encoding="utf-8")
        diff_res = self.run_cli("diff", "--swarm", swarm_id, "--member", "worker")
        self.assertEqual(diff_res["swarm_id"], swarm_id)
        self.assertNotIn("swarmId", diff_res)
        self.assertTrue(diff_res["base"])
        self.assertIn("worker commit", diff_res["commits"])
        self.assertIn("worker commit", diff_res["diff"])
        self.assertIn("committed change", diff_res["diff"])
        self.assertIn("uncommitted change", diff_res["diff"])
        self.assertFalse(diff_res["truncated"])
        self.assertEqual(diff_res["errors"], [])
        self.assertEqual(diff_res["error"], "")
        self.assertIn("worker", diff_res["status"])

        (wt / "README.md").write_text("# Demo\n" + "x" * 30000 + "\n", encoding="utf-8")
        big = self.run_cli("diff", "--swarm", swarm_id, "--member", "worker")
        self.assertTrue(big["truncated"])
        self.assertIn("truncated", big["diff"])
        self.assertGreater(len(big["diff"]), 24000)
        self.assertLess(len(big["diff"]), 24500)

        self._add(swarm_id, "runner", agent="claude", workspace="inherit")
        (self.repo / "README.md").write_text("# Demo\ninherit change\n", encoding="utf-8")
        inh_diff = self.run_cli("diff", "--swarm", swarm_id, "--member", "runner")
        self.assertEqual(inh_diff["branch"], "")
        self.assertIn("inherit change", inh_diff["diff"])
        self.assertIn("Inherit workspace", inh_diff["diff"])
        self.assertEqual(inh_diff["commits"], "")

        nogit = self.root / "nogit"
        nogit.mkdir()
        ng_init = self.run_cli("init", "--cwd", str(nogit), "--title", "No Git", "--coordinator-agent", "human")
        ng_id = ng_init["swarm"]["swarm_id"]
        self.run_cli(
            "add", "--swarm", ng_id, "--name", "plain", "--agent", "claude",
            "--workspace", "inherit", "--no-spawn", "--brief", "Plain.",
        )
        err = self.run_cli("diff", "--swarm", ng_id, "--member", "plain", expect_ok=False)
        self.assertEqual(err["code"], "not_git_repo")

    def test_stop_and_revive_refuse_unknown_terminal_liveness(self) -> None:
        swarm_id = self._new_swarm("Liveness")
        w = self._add(swarm_id, "w", agent="claude")["added"][0]
        addr = w["terminal_address"]
        err = self.run_cli(
            "kill", "--swarm", swarm_id, "--member", "w",
            env_extra={"TEST_HC_FAIL_KILL": "1", "TEST_HC_GET_FAIL": "1"}, expect_ok=False,
        )
        self.assertEqual(err["code"], "kill_failed")
        self.assertIn("unable to confirm", err["message"])
        terms = self._load_terms()
        self.assertEqual(terms[addr]["state"], "live")
        member = next(m for m in self.run_cli("snapshot", "--swarm", swarm_id)["active"]["members"] if m["name"] == "w")
        self.assertEqual(member["lifecycle"], "active")

        runs_before = len([c for c in self._hc_calls() if c and c[0] == "run"])
        err = self.run_cli(
            "revive", "--swarm", swarm_id, "--member", "w",
            env_extra={"TEST_HC_GET_FAIL": "1"}, expect_ok=False,
        )
        self.assertEqual(err["code"], "terminal_unknown")
        self.assertEqual(len([c for c in self._hc_calls() if c and c[0] == "run"]), runs_before)

        mod = self._import_swarm()
        with mock.patch.dict(os.environ, self.cli_env(), clear=False):
            with mock.patch.object(mod, "run_hc", side_effect=mod.SwarmError("hc timed out", "hc_timeout")):
                ok, msg = mod.stop_member_terminal(addr)
            self.assertFalse(ok)
            self.assertIn("unable to confirm", msg)
            with mock.patch.dict(os.environ, {"TEST_HC_GET_FAIL": "1"}, clear=False):
                self.assertEqual(mod.probe_hc_terminal(addr)[0], "unknown")
            self.assertEqual(mod.probe_hc_terminal("t999")[0], "dead")
            terms = self._load_terms()
            terms[addr]["state"] = "finished"
            self._write_terms()
            self.assertEqual(mod.probe_hc_terminal(addr)[0], "dead")
            with mock.patch.dict(os.environ, {"TEST_HC_FAIL_KILL": "1"}, clear=False):
                ok_dead, _ = mod.stop_member_terminal(addr)
            self.assertTrue(ok_dead)

        self._exec_db(
            "UPDATE members SET lifecycle = 'stopped' WHERE swarm_id = ? AND name = ?",
            (swarm_id, "w"),
        )
        err = self.run_cli(
            "revive", "--swarm", swarm_id, "--member", "w",
            env_extra={"TEST_HC_GET_FAIL": "1"}, expect_ok=False,
        )
        self.assertEqual(err["code"], "terminal_unknown")
        revived = self.run_cli("revive", "--swarm", swarm_id, "--member", "w")
        self.assertTrue(revived["revived"])
        self.assertNotEqual(revived["terminal_address"], addr)

    def test_action_posts_do_not_swallow_unread_goal_and_member_post_keeps_cursor(self) -> None:
        self._set_term("t10", status="working")
        init = self.run_cli(
            "init", "--coordinator-address", "t10", "--cwd", str(self.repo),
            "--title", "Bound Actions", "--goal", "Keep the goal unread",
        )
        swarm_id = init["swarm"]["swarm_id"]
        self._add(swarm_id, "w", agent="claude")
        self._add(swarm_id, "k", agent="claude")
        self.assertEqual(self._member_db(swarm_id, "coordinator")["last_read_seq"], 0)
        self.run_cli("switch", "--swarm", swarm_id, "--member", "w", "--agent", "codex")
        self.assertEqual(self._member_db(swarm_id, "coordinator")["last_read_seq"], 0)
        self.run_cli("kill", "--swarm", swarm_id, "--member", "k")
        self.assertEqual(self._member_db(swarm_id, "coordinator")["last_read_seq"], 0)
        forced = self.run_cli("set", "--swarm", swarm_id, "--status", "completed", "--force")
        self.assertEqual(forced["status"], "completed")
        self.assertEqual(forced["verification"]["unverified_members"], ["w"])
        self.assertEqual(self._member_db(swarm_id, "coordinator")["last_read_seq"], 0)
        self.run_cli("close", "--swarm", swarm_id)
        self.assertEqual(self._member_db(swarm_id, "coordinator")["last_read_seq"], 0)
        self.run_cli("set", "--swarm", swarm_id, "--status", "active")
        self.assertEqual(self._member_db(swarm_id, "coordinator")["last_read_seq"], 0)
        self._set_term("t10", status="idle")
        tick = self.run_cli("tick", "--swarm", swarm_id)
        self.assertEqual([d["member"] for d in tick["deliveries"]], ["coordinator"])
        sends = [c for c in self._hc_calls() if c[:2] == ["send", "t10"]]
        self.assertTrue(sends and "Keep the goal unread" in sends[-1][2])

        sid2 = self._new_swarm("Member Post Cursor")
        t2 = self._add(sid2, "w", agent="pi")["added"][0]["terminal_address"]
        self._set_term(t2, status="working")
        self.run_cli("post", "--swarm", sid2, "--from", "user", "--body", "@w early mention")
        before = self._member_db(sid2, "w")
        self.run_cli("post", "--swarm", sid2, "--body", "worker reply", env_extra={"HC_TERMINAL_ID": t2})
        after = self._member_db(sid2, "w")
        self.assertEqual(after["last_read_seq"], before["last_read_seq"])
        self._set_term(t2, status="idle")
        tick2 = self.run_cli("tick", "--swarm", sid2)
        self.assertEqual([d["member"] for d in tick2["deliveries"]], ["w"])
        send2 = [c for c in self._hc_calls() if c[:2] == ["send", t2]]
        self.assertTrue(send2 and "early mention" in send2[-1][2])

    def test_killed_member_auto_task_does_not_block_completion(self) -> None:
        swarm_id = self._new_swarm("Killed Tasks")
        self.run_cli(
            "add", "--swarm", swarm_id, "--name", "w", "--agent", "claude",
            "--no-spawn", "--brief", "Slice.",
        )
        self.run_cli("kill", "--swarm", swarm_id, "--member", "w")
        snap = self.run_cli("snapshot", "--swarm", swarm_id)
        self.assertFalse(any(t.get("member") == "w" for t in snap["active"]["tasks"]))
        updated = self.run_cli(
            "task", "--swarm", swarm_id, "--id", "t-w", "--title", "Slice",
            "--member", "w", "--status", "pending",
        )
        self.assertEqual(updated["status"], "pending")
        done = self.run_cli("complete", "--swarm", swarm_id)
        self.assertEqual(done["status"], "completed")

    def test_bootstrap_and_docs_teach_task_and_verified_completion(self) -> None:
        swarm_id = self._new_swarm("Guidance")
        added = self.run_cli(
            "add", "--swarm", swarm_id, "--name", "worker", "--agent", "pi",
            "--workspace", "inherit", "--brief", "Follow the docs.",
        )
        addr = added["added"][0]["terminal_address"]
        run_calls = [
            c for c in self._hc_calls()
            if c and c[0] == "run" and "herdr.swarm.member=worker" in c
        ]
        bootstrap_text = " ".join(run_calls[-1])
        self.assertIn(f"task --swarm {swarm_id} --member worker --status done", bootstrap_text)
        self.assertIn("[verified]", bootstrap_text)
        mod = self._import_swarm()
        with mock.patch.dict(os.environ, self.cli_env(), clear=False):
            coord_prompt = mod.build_worker_bootstrap_prompt(
                {"swarm_id": swarm_id, "title": "Guidance", "goal": ""},
                "coordinator", "coordinator", "inherit", str(self.repo), None, "goal", [],
            )
        self.assertIn(f"task --swarm {swarm_id} --member <member-name> --status done", coord_prompt)
        for rel in (
            "skills/office-swarm/SKILL.md",
            "adapters/claude/commands/office-swarm.md",
            "extensions/office-swarm.ts",
        ):
            text = (PROJECT / rel).read_text(encoding="utf-8")
            self.assertIn("task --", text, msg=rel)
            self.assertIn("[verified]", text, msg=rel)
        adapter_text = (PROJECT / "adapters/claude/commands/office-swarm.md").read_text(encoding="utf-8")
        self.assertIn("SWARM_ID=$(", adapter_text)
        self.assertIn('task --swarm "$SWARM_ID"', adapter_text)
        self.assertIn('complete --swarm "$SWARM_ID"', adapter_text)
        task_res = self.run_cli(
            "task", "--swarm", swarm_id, "--member", "worker", "--status", "done",
            env_extra={"HC_TERMINAL_ID": addr},
        )
        self.assertEqual(task_res["status"], "done")
        done = self.run_cli("complete", "--swarm", swarm_id)
        self.assertEqual(done["status"], "completed")

    def test_cross_swarm_completed_terminal_invalid_sender_and_auth(self) -> None:
        old_id = self._new_swarm("Old Swarm")
        a_addr = self._add(old_id, "a", agent="claude")["added"][0]["terminal_address"]
        self.run_cli("close", "--swarm", old_id, "--archive")
        new_id = self._new_swarm("Active Swarm")
        added = self.run_cli(
            "add", "--swarm", new_id, "--name", "c", "--agent", "claude", "--brief", "Cross.",
            env_extra={"HC_TERMINAL_ID": a_addr},
        )
        self.assertEqual(added["added"][0]["name"], "c")
        posted = self.run_cli(
            "post", "--swarm", new_id, "--from", "user", "--body", "from archived terminal",
            env_extra={"HC_TERMINAL_ID": a_addr},
        )
        self.assertEqual(posted["post"]["sender"], "user")

        active_other_id = self._new_swarm("Other Active")
        c_addr = self._add(active_other_id, "c", agent="claude")["added"][0]["terminal_address"]
        err = self.run_cli(
            "post", "--swarm", new_id, "--from", "user", "--body", "cross active",
            env_extra={"HC_TERMINAL_ID": c_addr}, expect_ok=False,
        )
        self.assertEqual(err["code"], "identity_mismatch")
        err = self.run_cli(
            "post", "--swarm", new_id, "--from", "Bad Name", "--body", "x", expect_ok=False,
        )
        self.assertEqual(err["code"], "invalid_sender")
        err = self.run_cli(
            "post", "--swarm", new_id, "--from", "ghost", "--body", "x", expect_ok=False,
        )
        self.assertEqual(err["code"], "invalid_sender")

        w_id = self._add(new_id, "w", agent="claude")["added"][0]["terminal_address"]
        err = self.run_cli(
            "revive", "--swarm", new_id, "--member", "w",
            env_extra={"HC_TERMINAL_ID": w_id}, expect_ok=False,
        )
        self.assertEqual(err["code"], "forbidden")
        err = self.run_cli(
            "thread", "--swarm", new_id, "--title", "Worker Thread",
            env_extra={"HC_TERMINAL_ID": w_id}, expect_ok=False,
        )
        self.assertEqual(err["code"], "forbidden")
        self.run_cli("thread", "--swarm", new_id, "--title", "Admin Thread")

    def test_diff_missing_workspace_and_detached_head_error_paths(self) -> None:
        repo2 = self.root / "missing-repo"
        repo2.mkdir()
        subprocess.run(["git", "init", "-q"], cwd=repo2, check=True)
        subprocess.run(["git", "config", "user.email", "test@example.com"], cwd=repo2, check=True)
        subprocess.run(["git", "config", "user.name", "Swarm Test"], cwd=repo2, check=True)
        (repo2 / "a.txt").write_text("a\n", encoding="utf-8")
        subprocess.run(["git", "add", "a.txt"], cwd=repo2, check=True)
        subprocess.run(["git", "commit", "-q", "-m", "init"], cwd=repo2, check=True)
        ng = self.run_cli("init", "--cwd", str(repo2), "--title", "Gone Repo", "--coordinator-agent", "human")
        nid = ng["swarm"]["swarm_id"]
        self.run_cli(
            "add", "--swarm", nid, "--name", "w", "--agent", "claude",
            "--workspace", "inherit", "--no-spawn", "--brief", "x",
        )
        shutil.rmtree(repo2)
        err = self.run_cli("diff", "--swarm", nid, "--member", "w", expect_ok=False)
        self.assertEqual(err["code"], "workspace_missing")

        sid = self._new_swarm("Detached Diff")
        init = self._add(sid, "worker", agent="claude", workspace="worktree")["added"][0]
        wt = Path(init["cwd"])
        subprocess.run(["git", "checkout", "-q", "--detach", "HEAD"], cwd=wt, check=True)
        (wt / "committed.txt").write_text("committed while detached\n", encoding="utf-8")
        subprocess.run(["git", "add", "committed.txt"], cwd=wt, check=True)
        subprocess.run(["git", "commit", "-q", "-m", "detached commit"], cwd=wt, check=True)
        (wt / "README.md").write_text("# Demo\ndetached uncommitted\n", encoding="utf-8")
        detached = self.run_cli("diff", "--swarm", sid, "--member", "worker")
        self.assertTrue(detached["detached"])
        self.assertEqual(detached["errors"], [])
        self.assertIn("detached commit", detached["commits"])
        self.assertIn("detached commit", detached["diff"])
        self.assertIn("committed while detached", detached["diff"])
        self.assertIn("detached uncommitted", detached["diff"])
        self._exec_db(
            "UPDATE swarms SET root_cwd = ? WHERE swarm_id = ?",
            (str(self.root / "no-such-root"), sid),
        )
        (wt / "README.md").write_text("# Demo\n" + "y" * 30000 + "\n", encoding="utf-8")
        broken = self.run_cli("diff", "--swarm", sid, "--member", "worker")
        self.assertEqual(broken["base"], "")
        self.assertTrue(broken["errors"])
        self.assertIn("root HEAD lookup failed", broken["error"])
        self.assertTrue(broken["truncated"])
        self.assertIn("truncated", broken["diff"])
        self.assertIn("=== Errors ===", broken["diff"])
        self.assertIn("root HEAD lookup failed", broken["diff"])
        self.assertLess(broken["diff"].index("truncated"), broken["diff"].index("=== Errors ==="))

    def test_spawn_failure_clears_pending_brief_and_revive_cleanup(self) -> None:
        swarm_id = self._new_swarm("Spawn Cleanup")
        err = self.run_cli(
            "add", "--swarm", swarm_id, "--name", "fail-gem", "--agent", "gemini",
            "--workspace", "inherit", "--brief", "Fail once.",
            env_extra={"TEST_HC_FAIL_RUN": "1"}, expect_ok=False,
        )
        self.assertEqual(err["code"], "spawn_failed")
        self.assertFalse((self.swarm_home / "swarms" / swarm_id / "briefs" / "fail-gem.md").exists())
        member = self._member_db(swarm_id, "fail-gem")
        self.assertEqual((member["lifecycle"], member["terminal_address"]), ("stopped", None))

        err = self.run_cli(
            "revive", "--swarm", swarm_id, "--member", "fail-gem",
            env_extra={"TEST_HC_FAIL_RUN": "1"}, expect_ok=False,
        )
        self.assertEqual(err["code"], "spawn_failed")
        self.assertFalse((self.swarm_home / "swarms" / swarm_id / "briefs" / "fail-gem.md").exists())
        member = self._member_db(swarm_id, "fail-gem")
        self.assertEqual((member["lifecycle"], member["terminal_address"]), ("stopped", None))
        self.assertTrue(member["delivery_error"])

        cinit = self.run_cli(
            "init", "--cwd", str(self.repo), "--title", "Coord Cleanup", "--coordinator-agent", "claude",
        )
        cid = cinit["swarm"]["swarm_id"]
        coord = self._member_db(cid, "coordinator")
        old_addr = coord["terminal_address"]
        self.assertTrue(old_addr)
        self._exec_db(
            "UPDATE members SET lifecycle = 'stopped', terminal_address = NULL WHERE swarm_id = ? AND name = 'coordinator'",
            (cid,),
        )
        self._exec_db("UPDATE swarms SET coordinator_address = ? WHERE swarm_id = ?", (old_addr, cid))
        err = self.run_cli(
            "revive", "--swarm", cid, "--member", "coordinator",
            env_extra={"TEST_HC_FAIL_RUN": "1"}, expect_ok=False,
        )
        self.assertEqual(err["code"], "spawn_failed")
        coord = self._member_db(cid, "coordinator")
        self.assertEqual((coord["lifecycle"], coord["terminal_address"]), ("stopped", None))
        self.assertTrue(coord["delivery_error"])
        snap = self.run_cli("snapshot", "--swarm", cid)["active"]
        self.assertIsNone(snap["swarm"]["coordinator_address"])

    def test_set_completed_force_and_negated_verification(self) -> None:
        sid = self._new_swarm("Force Set")
        self._add(sid, "w", agent="claude", workspace="inherit")
        res = self.run_cli("set", "--swarm", sid, "--status", "completed", "--force")
        self.assertEqual(res["status"], "completed")
        self.assertIn("verification", res)
        self.assertIn("w", res["verification"]["unverified_members"])

        sid2 = self._new_swarm("Negated Verified")
        self.run_cli("add", "--swarm", sid2, "--name", "w", "--agent", "claude", "--workspace", "inherit", "--brief", "Slice.")
        self.run_cli("add", "--swarm", sid2, "--name", "v", "--role", "verifier", "--agent", "claude", "--workspace", "inherit", "--brief", "Verify.")
        self.run_cli("post", "--swarm", sid2, "--from", "v", "--body", "@coordinator not [verified] still broken")
        snap0 = self.run_cli("snapshot", "--swarm", sid2)
        v_auto = next(t for t in snap0["active"]["tasks"] if t["member"] == "v")
        self.assertNotEqual(v_auto["status"], "done")
        self.run_cli("task", "--swarm", sid2, "--id", "t-w", "--title", "Worker", "--member", "w", "--status", "done")
        self.run_cli("task", "--swarm", sid2, "--id", "t-v", "--title", "Verify", "--member", "v", "--status", "done")
        err = self.run_cli("complete", "--swarm", sid2, expect_ok=False)
        self.assertEqual(err["code"], "verification_required")
        mod = self._import_swarm()
        self.assertFalse(mod.has_verified_tag("not [verified]"))
        self.assertFalse(mod.has_verified_tag("not   [verified]"))
        self.assertFalse(mod.has_verified_tag("not yet [verified]"))
        self.assertFalse(mod.has_verified_tag("not fully [verified]"))
        self.assertTrue(mod.has_verified_tag("[verified]"))
        self.assertTrue(mod.has_verified_tag("all good [verified]"))
        self.assertTrue(mod.has_verified_tag("not [verified] ... but all good [verified]"))
        self.assertFalse(mod.has_verified_tag("[verified] initially; not [verified] on recheck"))
        self.assertTrue(mod.VERIFIED_TAG_RE.search("[verified]") is not None)

    def test_bind_self_without_terminal_queues_goal(self) -> None:
        for extra in ((), ("--coordinator-agent", "claude", "--no-spawn")):
            args = [
                "init", "--bind-self", "--cwd", str(self.repo), "--title", "Unbound",
                "--goal", "Queue this goal", *extra,
            ]
            init = self.run_cli(*args)
            self.assertEqual(init["posts"][0]["sender"], "user")
            coord = next(m for m in init["members"] if m["name"] == "coordinator")
            self.assertEqual(coord["last_read_seq"], 0)
            self.assertEqual(coord["unread_mentions"], 1)

    def test_steer_wraps_hc_error_and_human_spawn_clears_stale_brief(self) -> None:
        swarm_id = self._new_swarm("Steer Error")
        self._add(swarm_id, "w", agent="claude")
        err = self.run_cli(
            "steer", "--swarm", swarm_id, "--member", "w", "--body", "hi",
            env_extra={"TEST_HC_FAIL_SEND": "1"}, expect_ok=False,
        )
        self.assertEqual(err["code"], "send_failed")
        self.assertIn("send failed", err["message"])
        mod = self._import_swarm()
        with mock.patch.dict(os.environ, self.cli_env(), clear=False):
            brief = self.swarm_home / "swarms" / swarm_id / "briefs" / "humanish.md"
            brief.parent.mkdir(parents=True, exist_ok=True)
            brief.write_text("stale", encoding="utf-8")
            with mod.connect_db() as conn:
                swarm = conn.execute("SELECT * FROM swarms WHERE swarm_id = ?", (swarm_id,)).fetchone()
                term, _argv, inline = mod.spawn_member_terminal(
                    swarm=swarm, member_name="humanish", role="worker",
                    profile=mod.resolve_agent_profile("human"), model="", workspace_mode="inherit",
                    cwd=str(self.repo), branch=None, brief="x", parent_address=None,
                )
            self.assertIsNone(term)
            self.assertTrue(inline)
            self.assertFalse(brief.exists())

    def test_failed_send_restore_does_not_overwrite_newer_delivery_claim(self) -> None:
        swarm_id = self._new_swarm("Stale Claim")
        t_rev = self._add(swarm_id, "reviewer", agent="pi")["added"][0]["terminal_address"]
        self._set_term(t_rev, status="working")
        self.run_cli("post", "--swarm", swarm_id, "--from", "user", "--body", "@reviewer queued")
        mod = self._import_swarm()
        self._set_term(t_rev, status="idle")

        def fake_run_hc(args, timeout=15.0):
            conn = sqlite3.connect(str(self.swarm_home / "swarm.sqlite3"))
            try:
                conn.execute(
                    "UPDATE members SET last_delivery_seq = 99, last_delivery_at = 123.0 WHERE swarm_id = ? AND name = ?",
                    (swarm_id, "reviewer"),
                )
                conn.commit()
            finally:
                conn.close()
            raise mod.SwarmError("send timed out", "hc_timeout")

        with mock.patch.dict(os.environ, self.cli_env(), clear=False):
            with mod.connect_db() as conn:
                live_map = {t_rev: {"address": t_rev, "state": "live", "status": "idle"}}
                with mock.patch.object(mod, "get_hc_terminal", return_value={"address": t_rev, "state": "live", "status": "idle"}):
                    with mock.patch.object(mod, "run_hc", side_effect=fake_run_hc):
                        deliveries, errors = mod.dispatch_unread_for_swarm(conn, swarm_id, live_map)
        self.assertEqual(deliveries, [])
        self.assertEqual(errors[0]["member"], "reviewer")
        after = self._member_db(swarm_id, "reviewer")
        self.assertEqual(after["last_delivery_seq"], 99)
        self.assertEqual(after["last_delivery_at"], 123.0)

    def test_bind_self_spawned_send_mode_coordinator_receives_goal_and_bootstrap(self) -> None:
        init = self.run_cli(
            "init", "--bind-self", "--coordinator-agent", "gemini", "--cwd", str(self.repo),
            "--title", "Bind Gemini", "--goal", "Coordinate gemini goal",
        )
        swarm_id = init["swarm"]["swarm_id"]
        coord = next(m for m in init["members"] if m["name"] == "coordinator")
        addr = coord["terminal_address"]
        self.assertTrue(addr)
        self.assertNotEqual(coord["agent_key"], "human")
        self.assertEqual(coord["last_read_seq"], 0)
        self.assertEqual(init["posts"][0]["sender"], "user")
        brief_path = self.swarm_home / "swarms" / swarm_id / "briefs" / "coordinator.md"
        self.assertTrue(brief_path.is_file())
        self._set_term(addr, status="idle")
        tick = self.run_cli("tick", "--swarm", swarm_id)
        self.assertEqual([d["member"] for d in tick["deliveries"]], ["coordinator"])
        sends = [c for c in self._hc_calls() if c[:2] == ["send", addr]]
        self.assertEqual(len(sends), 1)
        self.assertIn("Coordinate gemini goal", sends[0][2])
        self.assertIn("Identity: @coordinator", sends[0][2])
        self.assertFalse(brief_path.exists())


if __name__ == "__main__":
    unittest.main()
