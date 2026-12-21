#!/usr/bin/env bash
# Builds the akouo speech engine and puts it at bin/akouo-engine, where akouo finds it
# and where `npm run app:mac` / `npm run dist` bundle it inside the app.
# The engine is built from an open-source speech recognition library (MIT licensed; see THIRD_PARTY_NOTICES.md).
# Needs: git, cmake and a C++ compiler (Xcode Command Line Tools on a Mac, build-essential on Linux).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/.engine-src"
BIN="$ROOT/bin"
REF="${AKOUO_ENGINE_REF:-master}"
UPSTREAM="https://github.com/ggml-org/whisper.cpp"

if [ ! -d "$SRC" ]; then
  git clone --depth 1 --branch "$REF" "$UPSTREAM" "$SRC"
fi

EXTRA=()
if [ "$(uname)" = "Darwin" ]; then EXTRA+=(-DGGML_METAL=ON -DGGML_METAL_EMBED_LIBRARY=ON); fi
cmake -S "$SRC" -B "$SRC/build" -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DWHISPER_BUILD_TESTS=OFF "${EXTRA[@]}"
cmake --build "$SRC/build" --config Release -j --target whisper-cli

mkdir -p "$BIN"
case "$(uname -s)" in
  MINGW*|MSYS*|CYGWIN*)
    # Windows (Git Bash): Visual Studio puts the program under bin/Release.
    EXE=""
    for f in "$SRC/build/bin/Release/whisper-cli.exe" "$SRC/build/bin/whisper-cli.exe"; do
      if [ -f "$f" ]; then EXE="$f"; break; fi
    done
    if [ -z "$EXE" ]; then echo "whisper-cli.exe not found after the build" >&2; exit 1; fi
    cp "$EXE" "$BIN/akouo-engine.exe"
    echo "✓ akouo speech engine ready at $BIN/akouo-engine.exe" ;;
  *)
    cp "$SRC/build/bin/whisper-cli" "$BIN/akouo-engine"
    echo "✓ akouo speech engine ready at $BIN/akouo-engine" ;;
esac
