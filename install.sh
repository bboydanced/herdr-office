#!/usr/bin/env bash
# Installs Herdr Office into Herdr App: the office layout, its theme and every office mod.
# Anything it would replace is moved to a timestamped backup folder first. Updating keeps your
# own office-agents files (jobs.json, replies.json, boss.md) untouched.
#
#   ./install.sh              install or update, run herdr-app check on every mod, switch to Office
#   ./install.sh --dry-run    print what it would do, change nothing
#   ./install.sh --uninstall  switch back to Herdr's main layout, remove the office files and
#                             swarm's data home (git worktrees are left in place)
#   ./install.sh --replace    also replace agent companion files that differ from the
#                             repo's (the old copy is backed up, mode 0600, first). Without it a
#                             differing companion file is refused, never silently overwritten.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
home=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
dry=0; uninstall=0; replace=0
for a in "$@"; do
  case $a in
    --dry-run) dry=1 ;;
    --uninstall) uninstall=1 ;;
    --replace) replace=1 ;;
    -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
    *) echo "unknown option: $a" >&2; exit 2 ;;
  esac
done

say() { printf '%s\n' "$*"; }
run() { if [ $dry = 1 ]; then say "  would: $*"; else "$@"; fi; }

MODS="office-agents office-chrome office-spaces office-tabs office-files office-lobby office-menu office-space-new office-usage office-usage-bar office-mascots office-swarm"
DATA="$MODS office"                     # each mod's data folder, plus the layout's own ("office")
KEEP="jobs.json replies.json boss.md"   # per-user files inside mods/office-agents, never overwritten on update
OBSOLETE="mods/office-inbox data/office-inbox mods/office-workflows data/office-workflows mods/office-add data/office-add mods/office-new-menu data/office-new-menu mods/office-aurora"   # what earlier versions installed and nothing reads now
# office-swarm's companion files, as "repo source:destination under $HOME". They live outside the
# Herdr home, in other tools' own folders: one skill for the agent CLIs (the shared ~/.agents and
# Antigravity's ~/.gemini/config), the Pi extension and the Claude command.
SWARM_FILES="skills/office-swarm/SKILL.md:.agents/skills/office-swarm/SKILL.md
skills/office-swarm/SKILL.md:.gemini/config/skills/office-swarm/SKILL.md
extensions/office-swarm.ts:.pi/agent/extensions/office-swarm.ts
adapters/claude/commands/office-swarm.md:.claude/commands/office-swarm.md"

COMPANIONS="$SWARM_FILES
skills/office-boss/SKILL.md:.agents/skills/office-boss/SKILL.md
skills/office-boss/agents/openai.yaml:.agents/skills/office-boss/agents/openai.yaml
adapters/claude/commands/office-boss.md:.claude/commands/office-boss.md"

# Agent companion files are on shared ground, so they keep the stricter
# rules of the swarm's upstream installer instead of copy_dir's: a symbolic link anywhere on the
# destination path refuses the file; a destination that differs from the repo's is refused unless
# --replace (which first backs the old copy up, mode 0600, into this run's backup folder); an
# identical one is left alone. They are checked before anything is changed, so a refusal leaves
# everything as it was.
companion_state() { # $1: source under repo, $2: destination under $HOME -> link | same | differs | new
  local p="$HOME/$2" top="${HOME%/}"
  while [ "$p" != "$top" ] && [ "$p" != / ]; do
    if [ -L "$p" ]; then echo link; return; fi
    p=$(dirname "$p")
  done
  if [ ! -f "$here/$1" ] || { [ -e "$HOME/$2" ] && [ ! -f "$HOME/$2" ]; }; then echo invalid; return; fi
  if [ ! -e "$HOME/$2" ]; then echo new; elif cmp -s "$here/$1" "$HOME/$2"; then echo same; else echo differs; fi
}

# office-swarm's shortcuts (keys.json in this repo) go into Herdr's own keys.json the way the
# swarm's upstream installer adds them: only into a keys.json that is already there, only keys you
# have not bound yourself (yours win), the old file backed up first. Uninstalling takes back only
# the ones still bound as ours. Needs python3, as the swarm itself does.
swarm_keys() { # $1: add | remove
  local keys="$home/keys.json" new rc
  if [ -L "$keys" ]; then say "  skipped (symbolic link): $keys"; return 0; fi
  if [ ! -f "$keys" ]; then [ "$1" = remove ] || say "  note: there is no $keys, so the office-swarm shortcuts were not added"; return 0; fi
  command -v python3 >/dev/null || { say "  note: python3 not found, so the office-swarm shortcuts were not changed"; return 0; }
  new=$(mktemp)
  python3 - "$1" "$here/keys.json" "$keys" "$new" <<'PY' && rc=0 || rc=$?
import json, sys
mode, ours_file, path, out = sys.argv[1:]
ours = json.load(open(ours_file, encoding="utf-8"))["global"]
try:
    data = json.load(open(path, encoding="utf-8"))
except (OSError, ValueError):
    sys.exit(2)
bound = data.setdefault("global", {}) if isinstance(data, dict) else None
if not isinstance(bound, dict):
    sys.exit(2)
changed = False
for key, command in ours.items():
    if mode == "add" and key not in bound:
        bound[key] = command; changed = True
        print(f"  shortcut {key}: {json.dumps(command)}")
    elif mode == "add" and bound[key] != command:
        print(f"  kept your own {key} (the office-swarm one is left unbound)")
    elif mode == "remove" and bound.get(key) == command:
        del bound[key]; changed = True
        print(f"  shortcut {key} taken back")
if changed:
    with open(out, "w", encoding="utf-8") as f:
        f.write(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
    sys.exit(3)
PY
  if [ $rc = 3 ]; then
    if [ $dry = 1 ]; then say "  would update: keys.json"; else
      if [ "$1" = add ]; then backed_up=1; mkdir -p "$backup"; cp "$keys" "$backup/keys.json"; fi
      cat "$new" > "$keys"
      say "  updated: keys.json"
    fi
  elif [ $rc != 0 ]; then say "  note: $keys is not plain JSON, so the office-swarm shortcuts were not changed"; fi
  rm -f "$new"
}

[ -d "$home" ] || { say "No Herdr App home at $home. Install Herdr App (herdr.dev) and start it once, then run this again."; exit 1; }

if [ $uninstall = 1 ]; then
  command -v herdr-app >/dev/null || { say "herdr-app is not on PATH; cannot switch layouts. Remove the office files by hand (see README)." ; exit 1; }
  run herdr-app do layout.switch '{"name":"main"}'
  for m in $MODS; do run rm -rf "$home/mods/$m"; done
  for d in $DATA; do [ -e "$home/data/$d" ] && run rm -rf "$home/data/$d"; done
  for o in $OBSOLETE; do [ -e "$home/$o" ] && run rm -rf "$home/$o"; done
  run rm -f "$home/layouts/office.json" "$home/layouts/office.png" "$home/themes/office-night.json"
  run rm -f "$home/backgrounds/midnight.jpg" "$home/backgrounds/violet-silk.jpg"
  while IFS=: read -r src dst; do
    case $(companion_state "$src" "$dst") in
      same) run rm -f "$HOME/$dst" ;;
      differs|link|invalid) say "  kept your companion file: $dst" ;;
    esac
  done <<< "$COMPANIONS"
  # Swarm's data home (swarm.py data_home() default). Member git worktrees under Herdr's
  # worktree directory are intentionally left in place; uninstall never deletes worktrees.
  [ -e "$HOME/.config/office-swarm" ] && run rm -rf "$HOME/.config/office-swarm"
  swarm_keys remove
  if [ $dry = 1 ]; then say "Nothing removed (dry run)."; else say "Office removed. (Herdr keeps the mod names in its own seen.json, which is harmless.)"; fi
  exit 0
fi

command -v herdr-app >/dev/null || say "note: herdr-app is not on PATH; files will be copied but the checks and the layout switch will be skipped."

stamp=$(date +%Y%m%d-%H%M%S)
backup="$home/backup-office-$stamp"
backed_up=0

move_aside() { # $1: path inside the Herdr home
  [ -e "$home/$1" ] || return 0
  backed_up=1
  run mkdir -p "$backup/$(dirname "$1")"
  run mv "$home/$1" "$backup/$1"
  if [ $dry = 1 ]; then say "  would back up: $1"; else say "  backed up: $1"; fi
}

# Copy files in batches per directory. Git ignores do not apply to a local
# checkout, and a mod may contain nested editor files or Python caches.
copy_mod() (
  shopt -s dotglob nullglob
  local src=$1 dst=$2 entry name
  local -a files=()
  if [[ ! -d $src || -L $src || ! -r $src || ! -x $src || -L $dst ]]; then
    say "Cannot copy mod directory: $src -> $dst" >&2
    exit 1
  fi
  mkdir -p "$dst"
  for entry in "$src"/*; do
    name=${entry##*/}
    case $name in gpui-kit.d.ts|jsconfig.json|__pycache__|*.pyc|.DS_Store) continue ;; esac
    if [[ -d $entry && ! -L $entry ]]; then
      copy_mod "$entry" "$dst/$name"
    else
      files+=("$entry")
    fi
  done
  if (( ${#files[@]} )); then cp -RP "${files[@]}" "$dst/"; fi
)

# A directory in mods/ counts as an office mod when it is one of ours by name; anything else that
# happens to share the name is still backed up, never silently overwritten.
copy_dir() { # $1: source dir under repo, $2: destination under home
  move_aside "$2"
  run mkdir -p "$home/$(dirname "$2")"
  if [[ $2 == mods/* ]]; then
    run copy_mod "$here/$1" "$home/$2"
    # Helpers and preserved preferences must be writable even from read-only sources.
    run chmod -R u+w "$home/$2"
  else
    run cp "$here/$1" "$home/$2"
  fi
  if [ $dry = 1 ]; then say "  would install: $2"; else say "  installed: $2"; fi
}

refused=0
while IFS=: read -r src dst; do
  case $(companion_state "$src" "$dst") in
    invalid) say "REFUSED (missing source or invalid destination): $dst"; refused=1 ;;
    link) say "REFUSED (symbolic link on path): $HOME/$dst"; refused=1 ;;
    differs) [ $replace = 1 ] || { say "REFUSED (differs from the repo's; re-run with --replace to back it up and overwrite): $HOME/$dst"; refused=1; } ;;
  esac
done <<< "$COMPANIONS"
[ $refused = 0 ] || { say "Nothing changed: some agent companion files were refused. Fix them (or re-run with --replace) and run this again."; exit 1; }

# Validate every canonical helper before moving any previous installation.
bash "$here/tools/sync-shared.sh" --check
say "Installing Herdr Office into $home"
run mkdir -p "$home/layouts" "$home/themes" "$home/mods"

copy_dir layouts/office.json "layouts/office.json"
[ -f "$here/layouts/office.png" ] && { move_aside "layouts/office.png"; run cp "$here/layouts/office.png" "$home/layouts/office.png"; if [ $dry = 1 ]; then say "  would install: layouts/office.png"; else say "  installed: layouts/office.png"; fi; }
copy_dir themes/office-night.json "themes/office-night.json"
run mkdir -p "$home/backgrounds"
for b in midnight.jpg violet-silk.jpg; do run cp "$here/backgrounds/$b" "$home/backgrounds/$b"; done
# Earlier versions' leftovers go to the backup too (files inside the office mods already do,
# with the mod they sat in).
for o in $OBSOLETE; do move_aside "$o"; done

for m in $MODS; do
  if [ "$m" = office-agents ] && [ -d "$home/mods/office-agents" ]; then
    # Update path: keep the user's own three files. Back the mod up, copy fresh, restore them.
    saved=""
    if [ $dry = 0 ]; then
      tmp=$(mktemp -d)
      for k in $KEEP; do
        [ -f "$home/mods/office-agents/$k" ] && cp "$home/mods/office-agents/$k" "$tmp/$k" && saved="$saved $k"
      done
    else
      for k in $KEEP; do [ -f "$home/mods/office-agents/$k" ] && saved="$saved $k"; done
    fi
    copy_dir "mods/office-agents" "mods/office-agents"
    if [ -n "${saved:-}" ]; then
      if [ $dry = 0 ]; then for k in $saved; do cp "$tmp/$k" "$home/mods/office-agents/$k"; done; rm -rf "$tmp"; fi
      say "  kept your office-agents files:$saved"
    fi
  else
    copy_dir "mods/$m" "mods/$m"
  fi
done

# A pristine or read-only checkout needs no generated files and no Node.
run bash "$here/tools/sync-shared.sh" --to "$home/mods"

# Agent companion files (checked before the install began), then Swarm shortcuts.
while IFS=: read -r src dst; do
  state=$(companion_state "$src" "$dst")
  case $state in
    link|invalid) say "REFUSED (changed path): $HOME/$dst"; exit 1 ;;
    differs) [ $replace = 1 ] || { say "REFUSED (changed file): $HOME/$dst"; exit 1; } ;;
  esac
  if [ "$state" = same ]; then say "  up to date: $dst"; continue; fi
  if [ "$state" = differs ]; then
    backed_up=1
    if [ $dry = 1 ]; then say "  would back up (0600): $dst"; else
      mkdir -p "$backup/swarm-companions/$(dirname "$dst")"
      cp "$HOME/$dst" "$backup/swarm-companions/$dst"
      chmod 600 "$backup/swarm-companions/$dst"
      say "  backed up (0600): $dst"
    fi
  fi
  run mkdir -p "$(dirname "$HOME/$dst")"
  run cp "$here/$src" "$HOME/$dst"
  if [ $dry = 1 ]; then say "  would install: $dst"; else say "  installed: $dst"; fi
done <<< "$COMPANIONS"
swarm_keys add

if [ $backed_up = 1 ]; then if [ $dry = 1 ]; then say "Backups would go to: $backup"; else say "Backups: $backup"; fi; fi

if command -v herdr-app >/dev/null; then
  fail=0
  for m in $MODS; do
    if [ $dry = 1 ]; then say "  would: herdr-app check $home/mods/$m"; else
      if herdr-app check "$home/mods/$m" >/dev/null 2>&1; then say "  check ok: $m"; else say "  CHECK FAILED: $m"; fail=1; fi
    fi
  done
  [ $fail = 1 ] && { say "Some mods failed herdr-app check; not switching layouts. Your backups are in $backup (if any were made)."; exit 1; }
  run herdr-app do layout.switch '{"name":"office"}'
  [ $dry = 1 ] || say "Switched to the Office layout. (ctrl-shift-l switches layouts any time.)"
fi
say "Done."
