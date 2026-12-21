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

# GGML_NATIVE=OFF: never tune the engine to the computer that builds it (GitHub's servers have
# newer processors than many PCs; a native build crashes elsewhere with "illegal instruction",
# Windows code 3221225501).
EXTRA=(-DGGML_NATIVE=OFF)
SHARED=OFF
case "$(uname -s)" in
  Darwin) EXTRA+=(-DGGML_METAL=ON -DGGML_METAL_EMBED_LIBRARY=ON) ;;
  MINGW*|MSYS*|CYGWIN*|Linux)
    # PCs: build one CPU part per processor generation; the engine picks the best one the
    # computer supports when it starts. This needs the engine split into DLLs/.so files.
    EXTRA+=(-DGGML_BACKEND_DL=ON -DGGML_CPU_ALL_VARIANTS=ON)
    SHARED=ON ;;
esac
cmake -S "$SRC" -B "$SRC/build" -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=$SHARED -DWHISPER_BUILD_TESTS=OFF "${EXTRA[@]}"
JOBS="${JOBS:-$(nproc 2>/dev/null || sysctl -n hw.ncpu 2>/dev/null || echo 2)}"
cmake --build "$SRC/build" --config Release -j "$JOBS"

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
    # The engine's DLLs (including one CPU part per processor generation) go next to it.
    find "$SRC/build/bin" -maxdepth 2 -name '*.dll' -exec cp {} "$BIN/" \;
    ls "$BIN"
    echo "✓ akouo speech engine ready at $BIN/akouo-engine.exe" ;;
  *)
    cp "$SRC/build/bin/whisper-cli" "$BIN/akouo-engine"
    if [ "$(uname -s)" = "Linux" ]; then
      find "$SRC/build" -name '*.so*' -exec cp -P {} "$BIN/" \;
    fi
    echo "✓ akouo speech engine ready at $BIN/akouo-engine" ;;
esac
