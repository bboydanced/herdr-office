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
[[ ! -L $mods/office-agents && ! -L $mods/office-agents/fx ]] || fail "invalid source directory"
copy() {
  local file=$1 source="$mods/office-agents/$1" name dir target
  shift
  [[ -f $source && -r $source && ! -L $source ]] || fail "missing or invalid $source"
  for name in "$@"; do
    dir="$to/office-$name"; target="$dir/$file"
    [[ -d $dir && ! -L $dir && -f $dir/mod.json ]] || fail "not a mod: $dir"
    [[ ! -L $dir/fx && ( ! -e $dir/fx || -d $dir/fx ) && ! -L $target && ( ! -e $target || -f $target ) ]] || fail "unsafe output: $target"
    if (( check )) || cmp -s "$source" "$target"; then continue; fi
    mkdir -p "${target%/*}"
    cp "$source" "$target"
  done
}

copy card.js menu files usage
copy neon.js spaces tabs lobby swarm
copy groups.js spaces space-new
copy lobby.js spaces tabs
copy worktrees.js spaces
for asset in fx.js fx/assets.js; do copy "$asset" spaces tabs chrome files; done
