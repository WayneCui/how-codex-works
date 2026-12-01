#!/usr/bin/env bash
# Smoke-test every chapter's teaching code with npm/tsx.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
fail=0
ok=0

run_one() {
  local dir="$1"
  shift
  local rel="${dir#"$ROOT"/}"
  local args=("$@")
  if [[ ! -f "$dir/package.json" ]]; then
    echo "SKIP $rel (no package.json)"
    return
  fi
  if (
    cd "$dir"
    if [[ ! -d node_modules ]]; then
      npm install --silent >/dev/null 2>"$ROOT/.verify-err.txt"
    fi
    if ((${#args[@]})); then
      npm start -- "${args[@]}" >"$ROOT/.verify-out.txt" 2>"$ROOT/.verify-err.txt"
    else
      npm start >"$ROOT/.verify-out.txt" 2>"$ROOT/.verify-err.txt"
    fi
  ); then
    echo "OK  $rel${args[*]:+ (${args[*]})}"
    ok=$((ok + 1))
  else
    echo "FAIL $rel"
    sed -n '1,30p' "$ROOT/.verify-err.txt" || true
    sed -n '1,20p' "$ROOT/.verify-out.txt" || true
    fail=$((fail + 1))
  fi
}

for d in "$ROOT"/*/ch*/code; do
  [[ -d "$d" ]] || continue
  name="$(basename "$(dirname "$d")")"
  case "$name" in
    ch22-mini-cli) run_one "$d" --yes "list files" ;;
    ch23-live-loop) echo "SKIP $name (needs DEEPSEEK_API_KEY; run by hand)" ;;
    *) run_one "$d" ;;
  esac
done

rm -f "$ROOT/.verify-out.txt" "$ROOT/.verify-err.txt"
echo "———"
echo "passed=$ok failed=$fail"
exit "$fail"
