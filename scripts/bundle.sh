#!/usr/bin/env bash
# Development build into target/bundle/magnetite-<version>/ (no archive), for running
# from the checkout. Same package as scripts/build.sh; see its --help.
# Usage: scripts/bundle.sh [--release]
set -euo pipefail
exec "$(dirname "$0")/build.sh" --no-archive --out "$(dirname "$0")/../target/bundle" "$@"
