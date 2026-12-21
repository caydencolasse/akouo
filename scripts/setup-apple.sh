#!/usr/bin/env bash
# Builds akouo's Apple Intelligence helper (bin/akouo-apple-ai).
# Needs a Mac with macOS 26 or later and Xcode 26 (or its Command Line Tools).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [ "$(uname)" != "Darwin" ]; then echo "Apple Intelligence is only available on a Mac; skipping."; exit 0; fi
if ! command -v swiftc >/dev/null; then echo "Install Xcode (or run: xcode-select --install), then try again."; exit 1; fi
mkdir -p "$ROOT/bin"
if swiftc -O -parse-as-library "$ROOT/native/apple-ai/main.swift" -o "$ROOT/bin/akouo-apple-ai"; then
  echo "✓ Apple Intelligence helper ready: $("$ROOT/bin/akouo-apple-ai" --status)"
else
  echo "Apple Intelligence helper needs macOS 26 and Xcode 26; skipping it."
fi

# The fn (🌐) key helper for hold-to-talk. Works on any recent macOS.
swiftc -O "$ROOT/native/fn-key/main.swift" -o "$ROOT/bin/akouo-keys" && echo "✓ fn key helper ready"
