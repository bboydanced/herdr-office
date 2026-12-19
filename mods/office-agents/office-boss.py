#!/usr/bin/env python3
"""Validate an in-session lead or forward a one-shot request to Office."""
from contextlib import contextmanager
import fcntl
import json
import os
from pathlib import Path
import re
import secrets
import stat
import subprocess
import sys
import time

MAX = 16 * 1024
TTL = 30
TOKEN = re.compile(r"[0-9a-f]{32}")
ADDRESS = re.compile(r"t[1-9][0-9bcdfghjkmnpqrstvwxyz]*")


class Refused(Exception):
    pass


def call(*cmd):
    try:
        r = subprocess.run(cmd, capture_output=True, stdin=subprocess.DEVNULL,
                           timeout=5, check=True)
        data = json.loads(r.stdout)
        if isinstance(data, dict) and "error" not in data:
            return data
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    # Herdr diagnostics can include argument values; don't print them.
    raise Refused(f"Cannot verify {cmd[0]} {cmd[1]}. Check the Office panel before retrying.")


def agent(address, role):
    if not isinstance(address, str) or not ADDRESS.fullmatch(address):
        raise Refused("Use a local agent terminal in Herdr (HC_TERMINAL_ID required).")
    term = call("hc", "get", address, "--json")
    labels, status = term.get("labels"), term.get("status")
    if (term.get("address") != address or term.get("state") != "live"
            or term.get("parent") or not isinstance(labels, dict)
            or labels.get("office.role", "") not in (("", "boss") if role is None else (role,))
            or any(labels.get(k) for k in ("office.task", "office.piece", "herdr.swarm.member"))
            or not isinstance(status, dict) or not status.get("app")
            or status.get("state") not in ("idle", "working", "done")
            or any(rec.get("state") == "blocked" for rec in term.get("records", {}).values())
            or not term.get("pid") or not term.get("created_ms")):
        raise Refused("Use a ready, independent reporting agent. Check Needs You first.")
    # hc has no --if done. Normal (non-forced) panel Send is safe here
    # only for a directly launched agent that cannot revert to a shell.
    if role and status["state"] == "done":
        argv = term.get("argv") or []
        if term.get("keep", True) or not argv or Path(argv[0]).name not in ("claude", "codex"):
            raise Refused("Use Send in Office for this finished turn.")
    return [address, term["created_ms"], term["pid"], status["app"]], labels


def caller_space(caller, *, lead=False):
    source, labels = agent(caller, None if lead else "")
    space = labels.get("herdr.space", "")
    if not isinstance(space, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", space):
        raise Refused("Cannot identify this terminal's local Space. Choose it in Office.")
    return source, space


def lead_here():
    # The invoking session is the coordinator. No discovery, labels or self-send.
    source, space = caller_space(os.environ.get("HC_TERMINAL_ID"), lead=True)
    mod = Path(__file__).resolve().parent
    playbook, hire = mod / "boss.md", mod / "hire.sh"
    if not playbook.is_file() or not hire.is_file():
        raise Refused("Missing Office playbook or hire script. Update Herdr Office.")
    print(json.dumps(dict(caller=source[0], space=space, playbook=str(playbook), hire=str(hire))))


def snapshot(caller, *, require_label=False, capture_tabs=False):
    source, space = caller_space(caller)
    # Pin an already labelled identity, but leave tab discovery to findBosses.
    rows = call("hc", "ls", "--json", "--label", "office.role=boss",
                "--label", "office.space=" + space)["terminals"]
    targets = [row["address"] for row in rows if "/" not in row["address"]]
    if not targets:
        if require_label:
            raise Refused(f"No verified Boss label in Space {space}. Check for a starting Boss in Office.")
        if not capture_tabs:
            return {"space": space, "caller": source, "boss": None}
        # Bind the fallback to the original layout, not a tab opened after send.
        rooms = call("herdr-app", "ls")["spaces"]
        tabs = [{"id": tab["id"], "name": tab.get("name"),
                 "agents": [[t["terminal"], t["app"]] for t in tab["terminals"] if t.get("app")]}
                for room in rooms if room["id"] == space and not room.get("machine")
                for tab in room["tabs"]]
        if not tabs:
            raise Refused("Cannot verify the caller's Space in Office.")
        return {"space": space, "caller": source, "boss": None, "tabs": tabs}
    if len(targets) != 1:
        raise Refused(f"Multiple Boss terminals in Space {space}. Check Office.")
    target, labels = agent(targets[0], "boss")
    if labels.get("office.space") != space or labels.get("herdr.space", space) != space:
        raise Refused("Boss Space mismatch. Check Office.")
    return {"space": space, "caller": source, "boss": target}


def inbox(leaf="handoffs"):
    config = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config")
    home = Path(os.environ.get("HERDR_APP_HOME") or config / "herdr-app")
    if not home.is_absolute() or home.resolve() != home or not home.is_dir():
        raise Refused("Use an absolute, local Herdr app home without symbolic links.")
    # With umask 002, Herdr creates 0775 directories even inside a private
    # ~/.config. Group write is harmless only behind an owner-only boundary.
    uid = os.getuid()
    parent = home.parent.lstat()
    private = parent.st_uid == uid and not parent.st_mode & 0o077
    path = home
    for part in (None, "data", "office-agents", leaf):
        if part:
            path /= part
            path.mkdir(mode=0o700, exist_ok=True)
        meta = path.lstat()
        forbidden = 0o077 if part == leaf else (0o002 if private else 0o022)
        if not stat.S_ISDIR(meta.st_mode) or meta.st_uid != uid or meta.st_mode & forbidden:
            raise Refused(f"Unsafe Office handoff directory: {path}. Check owner and permissions.")
        private = private or not meta.st_mode & 0o077
    return path


def check_request(text):
    if (not isinstance(text, str) or not text.strip() or len(text.encode()) > MAX
            or re.search(r"[\x00-\x09\x0b-\x1f\x7f-\x9f]", text)):
        raise Refused("Provide a non-empty request up to 16 KiB, without control characters.")


def review_checkout(ticket, root, revision, *, boss_only=False):
    # Pin both actual terminal worktrees, including any parked Boss. The UI
    # alone cannot detect a cwd change in the gap before the panel claims it.
    if not isinstance(root, str) or not os.path.isabs(root):
        raise Refused("Invalid review root.")
    for key in (("boss",) if boss_only else ("caller", "boss")):
        cwd = call("hc", "get", ticket[key][0], "--json").get("cwd")
        if not isinstance(cwd, str) or not os.path.isabs(cwd):
            raise Refused("Cannot confirm terminal folder.")
        try:
            result = subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=cwd,
                                    capture_output=True, timeout=3, check=True)
        except (OSError, subprocess.SubprocessError):
            raise Refused("Cannot confirm review worktree.")
        if result.stdout.decode().removesuffix("\n") != root:
            raise Refused("Both agents must use the selected review worktree.")

    try:
        result = subprocess.run(["git", "--no-optional-locks", "-c", "core.fsmonitor=false",
                                 "status", "--porcelain=v2", "--branch", "--no-ahead-behind",
                                 "--untracked-files=no", "--", ":(top,exclude,glob)**"],
                                cwd=root, capture_output=True, timeout=3, check=True)
    except (OSError, subprocess.SubprocessError):
        raise Refused("Cannot confirm review revision.")
    fields = result.stdout.decode().splitlines()
    if len(revision) != 2 or any("# branch." + key + " " + value not in fields
                                 for key, value in zip(("head", "oid"), revision)):
        raise Refused("Review branch or HEAD changed.")


RUN = re.compile(r"b-[A-Za-z0-9_-]{1,96}")
REPORT_MAX = 64 * 1024
REVIEW_TTL = 24 * 60 * 60


@contextmanager
def review_record(run):
    """Serialize short record updates. Never hold the lock while calling hc or Git."""
    if not isinstance(run, str) or not RUN.fullmatch(run):
        raise Refused("Invalid review ID.")
    folder = inbox("review-results")
    file = folder / run
    fd = os.open(folder, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        now = time.time()
        for old in folder.iterdir():
            owned_name = RUN.fullmatch(old.name) or re.fullmatch(r"\.tmp-[a-f0-9]{32}", old.name)
            if owned_name and now - old.lstat().st_mtime >= REVIEW_TTL:
                old.unlink(missing_ok=True)
        try:
            stream = os.open(file, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        except FileNotFoundError:
            record = None
        else:
            with os.fdopen(stream, "rb") as f:
                meta = os.fstat(stream)
                if (not stat.S_ISREG(meta.st_mode) or meta.st_uid != os.getuid()
                        or meta.st_mode & 0o077 or meta.st_nlink != 1 or meta.st_size > REPORT_MAX * 3):
                    raise Refused("Unsafe review record.")
                record = json.load(f)
            if not 0 <= now - record["issued"] < REVIEW_TTL:
                file.unlink()
                record = None
        yield file, record
    finally:
        os.close(fd)


def save_review(file, record):
    temp = file.with_name(".tmp-" + secrets.token_hex(16))
    with os.fdopen(os.open(temp, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "wb") as f:
        try:
            f.write(json.dumps(record, ensure_ascii=False).encode())
            f.flush()
            os.utime(temp, (record["issued"], record["issued"]))
            os.replace(temp, file)
        finally:
            temp.unlink(missing_ok=True)


def review_verdict(run):
    raw = sys.stdin.buffer.read(REPORT_MAX + 2).removesuffix(b"\n")
    if len(raw) > REPORT_MAX:
        raise Refused("Review report exceeds 64 KiB.")
    data = json.loads(raw.decode())
    rows = data.get("verdicts")
    if (type(data.get("version")) is not int or data["version"] != 1 or data.get("run") != run
            or not isinstance(rows, list) or not rows or "findings" in data):
        raise Refused("Expected a version 1 verdict report for this run.")
    ids, verdicts = set(), []
    for row in rows:
        key, verdict, evidence = row["id"], row["verdict"], row["evidence"]
        if (not re.fullmatch(r"f-[1-9][0-9]*", key) or key in ids or verdict not in ("fixed", "still open")
                or not isinstance(evidence, str) or not evidence.strip() or len(evidence) > 2000 or "\x00" in evidence):
            raise Refused("Expected unique finding IDs and a verdict with evidence for each.")
        ids.add(key)
        verdicts.append(dict(id=key, verdict=verdict, evidence=evidence))
    report = json.dumps(dict(version=1, run=run, verdicts=verdicts), ensure_ascii=False, separators=(",", ":"))
    if len(report.encode()) > REPORT_MAX:
        raise Refused("Review report exceeds 64 KiB.")
    with review_record(run) as (_, record):
        if not record or not record.get("active") or record.get("report"):
            raise Refused("No active review awaiting this report.")
        if record.get("ids") is not None and ids != set(record["ids"]):
            raise Refused("Verdicts do not match the selected findings.")
    boss, labels = agent(os.environ.get("HC_TERMINAL_ID"), "boss")
    if (boss != record["boss"] or labels.get("office.space") != record["space"]
            or labels.get("herdr.space", record["space"]) != record["space"]):
        raise Refused("Only the original Boss can report this review.")
    review_checkout(record, record["root"], record["revision"], boss_only=True)
    with review_record(run) as (file, latest):
        if latest != record:
            raise Refused("Review changed while validating the report.")
        save_review(file, dict(record, report=report))
    print("Submitted for user confirmation in Findings.")


def get_review(command, run, space, root, head):
    with review_record(run) as (file, record):
        if not record:
            return
        if (space, root, head) != (record["space"], record["root"], record["revision"][1]):
            raise Refused("Review target mismatch.")
        if command == "drop-review":
            file.unlink()
        else:
            sys.stdout.buffer.write(record.get("report", "").encode())


def send_review():
    payload = json.loads(sys.stdin.buffer.read(MAX * 3 + 1))
    request, expected, root = payload["task"], payload["target"], payload["root"]
    check_request(request)
    ticket = snapshot(expected["caller"][0], require_label=True)
    if ticket != expected:
        raise Refused("Review target changed.")
    review_checkout(ticket, root, payload["revision"])
    ticket["review_revision"] = payload["revision"]
    ticket["review_root"] = root
    if "run" in payload:
        run = payload["run"]
        with review_record(run) as (file, record):
            if record:
                raise Refused("This review ID was already sent.")
            ticket["review_run"] = run
            ticket["review_nonce"] = secrets.token_hex(16)
            save_review(file, dict(issued=time.time(), nonce=ticket["review_nonce"], boss=ticket["boss"],
                                   root=root, space=ticket["space"], revision=payload["revision"], ids=payload.get("ids")))
    try:
        forward(ticket, request, time.time_ns() // 1_000_000)
    except (OSError, Refused):
        if "review_run" in ticket:
            with review_record(ticket["review_run"]) as (file, record):
                if record and record["nonce"] == ticket["review_nonce"] and not record.get("active"):
                    file.unlink()
        raise


def send():
    raw = sys.stdin.buffer.read(MAX + 2)
    if len(raw) > MAX and not (len(raw) == MAX + 1 and raw.endswith(b"\n")):
        raise Refused("Request exceeds 16 KiB.")
    request = raw.decode().replace("\r\n", "\n").removesuffix("\n")
    check_request(request)
    issued_ms = time.time_ns() // 1_000_000
    ticket = snapshot(os.environ.get("HC_TERMINAL_ID"), capture_tabs=True)
    forward(ticket, request, issued_ms)


def forward(ticket, request, issued_ms):
    path = inbox()
    # Clean abandoned tickets on demand. No watcher or background sweep.
    for old in path.iterdir():
        if TOKEN.fullmatch(old.name):
            try:
                if time.time() - old.lstat().st_mtime > TTL:
                    old.unlink()
            except FileNotFoundError:
                pass
    call("herdr-app", "do", "layout.select", "--stack", "panel-body", "--child", "office")
    call("herdr-app", "do", "layout.show", "--id", "panel")
    token = secrets.token_hex(16)
    file = path / token
    # The desktop broadcasts only the command suffix, and logs unknown
    # commands. Pass an opaque token, never the prompt, on that channel.
    fd = os.open(file, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(dict(ticket, request=request, issued_ms=issued_ms), f, ensure_ascii=False)
        if call("herdr-app", "do", "office-agents.boss-request:" + token).get("ok") is not True:
            raise Refused("Dispatch unconfirmed. Check Office before retrying.")
    except BaseException:
        file.unlink(missing_ok=True)
        raise
    print(f"Forwarded to Office for Space {ticket['space']}. Check the panel for delivery; do not resend automatically.")


def claim(token):
    if not TOKEN.fullmatch(token):
        raise Refused("Invalid handoff.")
    file = inbox() / token
    # Only the first shown panel to unlink this ticket can dispatch it.
    try:
        fd = os.open(file, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, "rb") as f:
            meta = os.fstat(fd)
            if not meta.st_nlink:
                return 3
            if (not stat.S_ISREG(meta.st_mode) or meta.st_uid != os.getuid()
                    or meta.st_mode & 0o077 or meta.st_nlink != 1 or meta.st_size > MAX * 3):
                raise Refused("Invalid handoff.")
            file.unlink()
            ticket = json.load(f)
    except FileNotFoundError:
        return 3  # another copy already claimed it
    check_request(ticket["request"])
    current = snapshot(ticket["caller"][0], require_label=bool(ticket["boss"]))
    if (not 0 <= time.time() - meta.st_mtime < TTL
            or any(ticket[k] != current[k] for k in ("caller", "space"))
            or (ticket["boss"] and ticket["boss"] != current["boss"])):
        raise Refused("Space or Boss changed, or handoff expired. Nothing sent.")
    if "review_root" in ticket:
        review_checkout(current, ticket["review_root"], ticket["review_revision"])
    if "review_run" in ticket:
        with review_record(ticket["review_run"]) as (file, record):
            if not record or record["nonce"] != ticket["review_nonce"]:
                raise Refused("This review was cancelled or expired.")
            save_review(file, dict(record, active=True))
    print(json.dumps(dict(ticket, boss=current["boss"])))
    return 0


if __name__ == "__main__":
    try:
        if sys.argv[1:] == ["lead"]:
            lead_here()
        elif sys.argv[1:] == ["check"]:
            target = snapshot(os.environ.get("HC_TERMINAL_ID"), require_label=True)
            print(f"Found Boss {target['boss'][0]} in Space {target['space']}. Routing only; nothing sent.")
        elif len(sys.argv) == 3 and sys.argv[1] == "report-review":
            review_verdict(sys.argv[2])
        elif len(sys.argv) == 6 and sys.argv[1] in ("read-review", "drop-review"):
            get_review(*sys.argv[1:])
        elif sys.argv[1:] == ["send-review"]:
            send_review()
        elif sys.argv[1:] == ["send"]:
            send()
        elif len(sys.argv) == 3 and sys.argv[1] == "claim":
            sys.exit(claim(sys.argv[2]))
        else:
            raise Refused("Run office-boss.py lead or check, or pipe a request to office-boss.py send.")
    except Refused as e:
        sys.exit(str(e))
    except (OSError, ValueError, KeyError, TypeError, IndexError, AttributeError, RecursionError):
        sys.exit("Invalid Office handoff or Herdr response. Check Office before retrying.")
