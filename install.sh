#!/usr/bin/env bash
# Installs Herdr Office into Herdr App: the office layout, its theme and every office mod.
# Anything it would replace is moved to a timestamped backup folder first. Updating keeps your
# own office-agents files (jobs.json, replies.json, boss.md) untouched.
#
#   ./install.sh              install or update, run herdr-app check on every mod, switch to Office
#   ./install.sh --dry-run    print what it would do, change nothing
#   ./install.sh --uninstall  switch back to Herdr's main layout and remove the office files
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
home=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
dry=0; uninstall=0
for a in "$@"; do
  case $a in
    --dry-run) dry=1 ;;
    --uninstall) uninstall=1 ;;
    -h|--help) sed -n '2,9p' "$0"; exit 0 ;;
    *) echo "unknown option: $a" >&2; exit 2 ;;
  esac
done

say() { printf '%s\n' "$*"; }
run() { if [ $dry = 1 ]; then say "  would: $*"; else "$@"; fi; }

MODS="office-agents office-workflows office-chrome office-spaces office-tabs office-files office-lobby office-add office-menu office-new-menu office-space-new office-usage office-mascots"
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
