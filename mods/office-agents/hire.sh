#!/bin/sh
# Hire an agent the way `hc run --bg --no-notify` does, but at the size of the
# pane it will sit in (half the boss's width): a hire started at hc's headless
# 200 columns draws its first message that wide, and it comes apart (split
# lines, grey blank rows) once the office seats it in a narrower pane.
#
#   sh hire.sh --name <role>-<topic> [--task "<few words>"] [--piece "<piece>"]
#     [--cwd <folder>] <agent or office-* template> [args...] <<'EOF'
#   <the task>
#   EOF
#
# Prints hc's run result as JSON (unwrapped from hc's JSON-RPC envelope, with
# first_message for a template); an error prints and exits 1. Needs hc, awk,
# sed and tr only.
set -eu

die() { printf 'hire.sh: %s\n' "$1" >&2; exit 2; }

name='' task='' piece='' cwd=$PWD
while [ $# -gt 0 ]; do
  case $1 in
    --name|--task|--piece|--cwd) [ $# -ge 2 ] || die "$1 needs a value" ;;
  esac
  case $1 in
    --name) name=$2; shift 2 ;;
    --task) task=$2; shift 2 ;;
    --piece) piece=$2; shift 2 ;;
    --cwd) cwd=$2; shift 2 ;;
    --) shift; break ;;
    -*) die "unknown option $1" ;;
    *) break ;;
  esac
done
[ -n "$name" ] || die "--name is required"
[ $# -gt 0 ] || die "no agent given"
[ -n "${HC_TERMINAL_ID:-}" ] || die "run it from the boss's terminal (no HC_TERMINAL_ID)"

# A JSON string of what comes in on stdin (newlines kept as \n).
json() {
  awk 'BEGIN { ORS = ""; printf "\"" }
    NR > 1 { printf "\\n" }
    { gsub(/\\/, "&&"); gsub(/"/, "\\\""); gsub(/\t/, "\\t"); gsub(/\r/, ""); gsub(/[\001-\037]/, ""); printf "%s", $0 }
    END { printf "\"" }'
}
str() { printf '%s' "$1" | json; }

argv=''
for a in "$@"; do argv="$argv${argv:+,}$(str "$a")"; done
if [ ! -t 0 ]; then
  body=$(json)
  [ "$body" = '""' ] || argv="$argv,$body"
fi

labels=''
[ -z "$task" ] || labels="\"office.task\":$(str "$task")"
[ -z "$piece" ] || labels="$labels${labels:+,}\"office.piece\":$(str "$piece")"

# Half the boss's width: every seat beside it (right of it, or down from that)
# is about that wide. Narrower than the pane is harmless; wider is what breaks.
me=$(hc get "$HC_TERMINAL_ID" --json 2>/dev/null | tr ',{}' '\n\n\n' || true)
cols=$(printf '%s\n' "$me" | sed -n 's/^ *"cols": *\([0-9][0-9]*\) *$/\1/p' | head -n 1)
rows=$(printf '%s\n' "$me" | sed -n 's/^ *"rows": *\([0-9][0-9]*\) *$/\1/p' | head -n 1)
size=''
if [ -n "$cols" ] && [ -n "$rows" ]; then
  cols=$((cols / 2 - 1)); [ "$cols" -ge 60 ] || cols=60
  [ "$rows" -ge 10 ] || rows=10
  size=",\"size\":{\"cols\":$cols,\"rows\":$rows}"
fi

# PATH from here: the core's own may lack the agent (nvm, ~/.local/bin).
req="{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"terminal.run\",\"params\":{\"argv\":[$argv],\"name\":$(str "$name"),\"cwd\":$(str "$cwd"),\"caller\":$(str "$HC_TERMINAL_ID"),\"parent\":$(str "$HC_TERMINAL_ID"),\"no_notify\":true,\"labels\":{$labels},\"env\":{\"PATH\":$(str "$PATH")}$size}}"

out=$(printf '%s\n' "$req" | hc connect)
printf '%s\n' "$out" | awk '
  { line = (NR == 1 ? $0 : line "\n" $0); lines = NR }
  END {
    s = line; n = length(s); a = 1
    while (a <= n && substr(s, a, 1) ~ /[ \t\r]/) a++
    b = n
    while (b >= a && substr(s, b, 1) ~ /[ \t\r]/) b--
    if (lines != 1 || a > b || substr(s, a, 1) != "{" || substr(s, b, 1) != "}") { print s; exit }
    i = a + 1; depth = 1; rpc = 0; res = ""
    while (i < b && depth > 0) {
      c = substr(s, i, 1)
      if (c == "\"") {
        j = i + 1
        while (j <= b) {
          d = substr(s, j, 1)
          if (d == "\\") j += 2
          else if (d == "\"") break
          else j++
        }
        str = substr(s, i + 1, j - i - 1)
        i = j + 1
        if (depth != 1) continue
        k = i
        while (k <= b && substr(s, k, 1) ~ /[ \t\r\n]/) k++
        if (substr(s, k, 1) != ":") continue
        k++
        while (k <= b && substr(s, k, 1) ~ /[ \t\r\n]/) k++
        if (str == "jsonrpc") rpc = 1
        if (str == "result" && substr(s, k, 1) == "{") {
          p = k; d2 = 0; inq = 0
          while (p <= b) {
            ch = substr(s, p, 1)
            if (inq) {
              if (ch == "\\") p++
              else if (ch == "\"") inq = 0
            } else if (ch == "\"") inq = 1
            else if (ch == "{") d2++
            else if (ch == "}" && --d2 == 0) { res = substr(s, k, p - k + 1); break }
            p++
          }
          i = p + 1
          continue
        }
        i = k
        continue
      }
      if (c == "{" || c == "[") depth++
      else if (c == "}" || c == "]") depth--
      i++
    }
    if (rpc && res != "") print res
    else print s
  }'
# Only before "argv": past it, hc echoes the task, which may say anything.
case ${out%%\"argv\"*} in
  *'"error":'*) exit 1 ;;
esac
