#!/usr/bin/env bash
# Installs Herdr Office into Herdr App: the office layout, its theme and every office mod.
# Anything it would replace is moved to a timestamped backup folder first. Updating keeps your
# own office-agents files (jobs.json, replies.json, boss.md) untouched.
#
#   ./install.sh              install or update, run herdr-app check on every mod, switch to Office
#   ./install.sh --dry-run    print what it would do, change nothing
#   ./install.sh --uninstall  switch back to Herdr's main layout and remove the office files
#   ./install.sh --replace    also replace office-swarm companion files that differ from the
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
    -h|--help) sed -n '2,9p' "$0"; exit 0 ;;
    *) echo "unknown option: $a" >&2; exit 2 ;;
  esac
done

say() { printf '%s\n' "$*"; }
run() { if [ $dry = 1 ]; then say "  would: $*"; else "$@"; fi; }

MODS="office-agents office-workflows office-chrome office-spaces office-tabs office-files office-lobby office-add office-menu office-new-menu office-space-new office-usage office-mascots office-swarm"
DATA="$MODS office"                     # each mod's data folder, plus the layout's own ("office")
KEEP="jobs.json replies.json boss.md"   # per-user files inside mods/office-agents, never overwritten on update
OBSOLETE="mods/office-inbox data/office-inbox"   # what earlier versions installed and nothing reads now

[ -d "$home" ] || { say "No Herdr App home at $home. Install Herdr App (herdr.dev) and start it once, then run this again."; exit 1; }

if [ $uninstall = 1 ]; then
  command -v herdr-app >/dev/null || { say "herdr-app is not on PATH; cannot switch layouts. Remove the office files by hand (see README)." ; exit 1; }
  run herdr-app do layout.switch '{"name":"main"}'
  for m in $MODS; do run rm -rf "$home/mods/$m"; done
  for d in $DATA; do [ -e "$home/data/$d" ] && run rm -rf "$home/data/$d"; done
  for o in $OBSOLETE; do [ -e "$home/$o" ] && run rm -rf "$home/$o"; done
  run rm -f "$home/layouts/office.json" "$home/layouts/office.png" "$home/themes/office-night.json"
  run rm -f "$HOME/.agents/skills/office-swarm/SKILL.md" "$HOME/.gemini/config/skills/office-swarm/SKILL.md" "$HOME/.pi/agent/extensions/office-swarm.ts" "$HOME/.claude/commands/office-swarm.md"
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

# A directory in mods/ counts as an office mod when it is one of ours by name; anything else that
# happens to share the name is still backed up, never silently overwritten.
copy_dir() { # $1: source dir under repo, $2: destination under home
  move_aside "$2"
  run mkdir -p "$home/$(dirname "$2")"
  run cp -R "$here/$1" "$home/$2"
  if [ $dry = 1 ]; then say "  would install: $2"; else say "  installed: $2"; fi
}

# The office-swarm companion files live outside the Herdr home, in other tools' own folders
# (the shared agent skills, the Pi extension, the Claude command). That is shared ground, so
# they keep the stricter rules of the swarm's upstream installer instead of copy_dir's:
# a symbolic link anywhere on the destination path refuses the file; a destination that
# differs from the repo's is refused unless --replace (which first backs the old copy up,
# mode 0600, into this run's backup folder); an identical destination is left alone.
swarm_fail=0
swarm_file() { # $1: source under repo, $2: destination under $HOME
  local src="$here/$1" dst="$HOME/$2" p="$HOME/$2"
  while [ "$p" != "$HOME" ]; do
    if [ -L "$p" ]; then say "  REFUSED (symbolic link on path): $dst"; swarm_fail=1; return; fi
    p=$(dirname "$p")
  done
  if [ -e "$dst" ]; then
    if cmp -s "$src" "$dst"; then say "  up to date: $2"; return; fi
    if [ $replace = 0 ]; then say "  REFUSED (differs from the repo's; re-run with --replace to back it up and overwrite): $dst"; swarm_fail=1; return; fi
    backed_up=1
    if [ $dry = 0 ]; then
      mkdir -p "$backup/swarm-companions/$(dirname "$2")"
      cp "$dst" "$backup/swarm-companions/$2"
      chmod 600 "$backup/swarm-companions/$2"
      say "  backed up (0600): $2"
    else
      say "  would back up (0600) + replace: $2"
    fi
  fi
  run mkdir -p "$(dirname "$dst")"
  run cp "$src" "$dst"
  if [ $dry = 1 ]; then say "  would install: $2"; else say "  installed: $2"; fi
}

say "Installing Herdr Office into $home"
run mkdir -p "$home/layouts" "$home/themes" "$home/mods"

copy_dir layouts/office.json "layouts/office.json"
[ -f "$here/layouts/office.png" ] && { move_aside "layouts/office.png"; run cp "$here/layouts/office.png" "$home/layouts/office.png"; if [ $dry = 1 ]; then say "  would install: layouts/office.png"; else say "  installed: layouts/office.png"; fi; }
copy_dir themes/office-night.json "themes/office-night.json"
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

# office-swarm's companion files (see swarm_file above): one skill file for the agent CLIs
# (shared ~/.agents and Antigravity's ~/.gemini/config), the Pi extension, the Claude command.
swarm_file "skills/office-swarm/SKILL.md" ".agents/skills/office-swarm/SKILL.md"
swarm_file "skills/office-swarm/SKILL.md" ".gemini/config/skills/office-swarm/SKILL.md"
swarm_file "extensions/office-swarm.ts" ".pi/agent/extensions/office-swarm.ts"
swarm_file "adapters/claude/commands/office-swarm.md" ".claude/commands/office-swarm.md"
if [ $swarm_fail = 1 ]; then say "Some office-swarm companion files were refused; not switching layouts. Fix them (or re-run with --replace) and run this again."; exit 1; fi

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
