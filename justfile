# arra-oracle-v3 task runner. `just` with no recipe lists them.

default:
    @just --list

# List every server endpoint: METHOD PATH FILE. Optional filter, e.g. `just endpoints forum`.
endpoints filter="":
    #!/usr/bin/env bash
    set -euo pipefail
    if [ -z "{{filter}}" ]; then
      bun scripts/gen-routes.ts --table
    else
      bun scripts/gen-routes.ts --table | rg -i -- "{{filter}}"
    fi

# Count endpoints per HTTP method.
endpoints-count:
    @bun scripts/gen-routes.ts --table | awk '{print $1}' | sort | uniq -c | sort -rn

# Regenerate every routes.gen.ts from the route('METHOD /path') lines.
routes-gen:
    bun scripts/gen-routes.ts

# Exit 1 if any routes.gen.ts is missing or stale.
routes-check:
    bun scripts/gen-routes.ts --check
