#!/bin/bash
# The whole test suite, group by group, one at a time (#3481): bash scripts/gate.sh        (run it in a clean checkout)
#   --list   print the groups it would run and the named skips, run nothing
#   <group>… run only these groups, for example: bash scripts/gate.sh tests/db/ tests/search/
# The groups are read from the files git tracks, never from a list kept by hand: a folder is run the day it is added.
# The last line is GATE_OK or GATE_RED with the number of failures that are not in KNOWN.
# Each group gets a HOME, a data dir and a TMPDIR of its own, so a test that names no database cannot reach a real one.
cd "$(dirname "$0")/.." || exit 2
BUN=${BUN:-$(command -v bun)}

# path | reason. A path is a test file or a folder that ends in /. Checked by tests/build/gate-covers-the-suite.test.ts.
SKIPS='tests/integration/docker-compose.test.ts | needs Docker; the nightly workflow runs it
tests/ui-audit/ | Playwright, needs a browser: bun run test:ui-audit
tests/e2e/contrast.spec.ts | Playwright, needs a browser: bun run test:e2e
frontend/e2e/ | Playwright, needs a browser'

# Failures delta has too: the start of the test name | reason. Everything else is red.
KNOWN='core mounts nothing of the door under /api/federation | hub door mount, open
a vector export leaves the shared store connected | needs a local Ollama on port 11434
it applies to an existing database: the rows and every other table stay as they were | the test is wrong, repaired in #3479'

names() { echo "$1" | sed 's/ | .*//'; }
files() { git ls-files -co --exclude-standard -- "${@:-.}" | grep -E '\.(test|spec)\.tsx?$' | sort; }
wanted() { # test files without the skipped ones
  files "$@" | while IFS= read -r f; do
    keep=1; while IFS= read -r s; do case "$s" in */) case "$f" in "$s"*) keep=0;; esac;; *) [ "$f" = "$s" ] && keep=0;; esac; done <<< "$(names "$SKIPS")"
    [ $keep = 1 ] && echo "$f"; done
}
# tests/<folder>/, but every folder of tests/http/ alone (one run of all of it crashes bun, #2867); outside tests/ <top>/<folder>/.
groups() {
  wanted | awk -F/ '$1=="tests" && $2=="http" { print (NF>3 ? "tests/http/" $3 "/" : "tests/http/*"); next }
    $1=="tests" { print (NF>2 ? "tests/" $2 "/" : "tests/*"); next } { print (NF>2 ? $1 "/" $2 "/" : $1 "/*") }' | sort -u
}
in_group() { case "$1" in *'/*') p=${1%\*}; wanted "$p" | awk -v p="$p" 'index(substr($0, length(p)+1), "/")==0';; *) wanted "$1";; esac; }

if [ "$1" = --list ]; then groups | sed 's/^/run  /'; echo "$SKIPS" | sed 's/^/skip /'; exit 0; fi
run=$(mktemp -d "${TMPDIR:-/tmp}/arra-gate-XXXXXX") || exit 2
trap 'chmod -R u+w "$run" 2>/dev/null; rm -r "$run"' EXIT; trap 'exit 130' INT TERM
if [ $# -gt 0 ]; then list=$(printf '%s\n' "$@"); else list=$(groups); fi
echo "gate $(git log --oneline -1 | cut -c1-70)"; start=$SECONDS; reds=0; ran=0; pass=0; failed=0; knowns=0; all=$(echo "$list" | grep -c .)
if [ $# = 0 ]; then "$BUN" x tsc --noEmit; code=$?; echo "tsc=$code"; [ $code = 0 ] || reds=1; fi

while IFS= read -r group; do
  t0=$SECONDS; ran=$((ran + 1)); box="$run/$ran"; mkdir -p "$box/home" "$box/data" "$box/tmp"; log="$run/$ran.log"
  set --; while IFS= read -r f; do [ -n "$f" ] && set -- "$@" "./$f"; done <<< "$(in_group "$group")"
  [ $# -gt 0 ] || { echo "$group  RED no test files"; reds=$((reds + 1)); continue; }
  for try in 1 2; do
    HOME="$box/home" ORACLE_DATA_DIR="$box/data" TMPDIR="$box/tmp" "$BUN" test --isolate "$@" > "$log" 2>&1 < /dev/null; code=$?
    case $code in 133|139) ;; *) break;; esac # bun itself crashed (SIGTRAP, SIGSEGV), no test failed: once more, and say so
    echo "  CRASH $group bun ended with code $code, try $try"
  done
  count() { grep -aE "^ *[0-9]+ $1\$" "$log" | tail -1 | tr -dc 0-9; }
  p=$(count pass); s=$(count skip); f=$(count fail); e=$(grep -aE '^ *[0-9]+ errors?$' "$log" | tail -1 | tr -dc 0-9); pass=$((pass + ${p:-0})); new=0; known=0
  while IFS= read -r line; do
    [ -n "$line" ] || continue; name=${line#(fail) }; is=0
    while IFS= read -r k; do case "$name" in "$k"*) is=1;; esac; done <<< "$(names "$KNOWN")"
    if [ $is = 1 ]; then known=$((known + 1)); echo "  KNOWN $group $name"; else new=$((new + 1)); echo "  RED   $group $name"; fi
  done <<< "$(grep -a '^(fail)' "$log" | sort -u)"
  # A group that ended badly without naming a test (a crash, a file that did not load, no result line) is red as well.
  if [ -z "$f" ] || [ "${e:-0}" -gt 0 ] || { [ $code != 0 ] && [ $((new + known)) = 0 ]; }; then new=$((new + 1)); echo "  RED   $group ended with code $code, ${e:-0} errors: $(grep -aE 'error:|panic' "$log" | head -1 | cut -c1-160)"; fi
  reds=$((reds + new)); failed=$((failed + new + known)); knowns=$((knowns + known)); printf '%-32s %3d files %5s pass %3s skip %3s fail %4ds\n' "$group" $# "${p:-0}" "${s:-0}" "${f:-?}" $((SECONDS - t0))
  chmod -R u+w "$box" 2>/dev/null; rm -r "$box"
done <<< "$list"
echo "$pass pass, $failed fail ($knowns known), $ran groups of $all, $((SECONDS - start)) s, skips: $(names "$SKIPS" | tr '\n' ' ')"
if [ $reds = 0 ]; then echo GATE_OK; else echo "GATE_RED $reds"; exit 1; fi
