from __future__ import annotations

import json
import os
from pathlib import Path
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
    addr = args[1]
    t = terms.get(addr)
    if not t or t.get("state") != "live":
        sys.exit(11)
    if t.get("status") == "blocked":
        sys.stderr.write("terminal is blocked\\n")
        sys.exit(9)
    print(json.dumps({"sent": True}))
elif cmd in ("kill", "rm"):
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


if __name__ == "__main__":
    unittest.main()
