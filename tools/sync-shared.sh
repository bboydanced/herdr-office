#!/usr/bin/env bash
# QuickJS imports must stay local. Only office-agents owns these files.
set -euo pipefail
mods=$(cd "$(dirname "$0")/../mods" && pwd)
to=$mods
case ${1:-} in
  --check) check=1 ;;
  --to) to=${2:?missing mods destination}; check=0 ;;
  '') check=0 ;;
  *) echo "Usage: bash tools/sync-shared.sh [--check | --to MODS_DIR]" >&2; exit 2 ;;
esac

fail() { echo "Office shared helper: $*" >&2; exit 1; }
[[ ! -L $mods/office-agents ]] || fail "invalid source directory"
copy() {
  local file=$1 source="$mods/office-agents/$1" name dir target
  shift
  [[ -f $source && -r $source && ! -L $source ]] || fail "missing or invalid $source"
  for name in "$@"; do
    dir="$to/office-$name"; target="$dir/$file"
    [[ -d $dir && ! -L $dir && -f $dir/mod.json ]] || fail "not a mod: $dir"
    [[ ! -L $target && ( ! -e $target || -f $target ) ]] || fail "unsafe output: $target"
    if (( check )) || cmp -s "$source" "$target"; then continue; fi
    cp "$source" "$target"
  done
}

copy card.js menu files usage
copy glass.js chrome spaces tabs usage usage-bar files swarm menu space-new mascots
copy desk-window.js swarm
copy neon.js spaces tabs lobby swarm
copy prompts.js swarm
copy approval.js swarm
copy icons.js swarm
copy groups.js spaces space-new
copy lobby.js spaces tabs menu
copy worktrees.js spaces
