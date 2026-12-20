#!/usr/bin/env bash
# Builds the whisper.cpp speech engine from source and puts `whisper-cli` in ./bin,
# where akouo finds it automatically (and where `npm run dist` bundles it into the app).
# Needs: git, cmake and a C++ compiler (Xcode Command Line Tools on a Mac, build-essential on Linux).
# Optional: pass a model name to download it too, e.g.  npm run setup:whisper -- base
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/.whisper.cpp"
BIN="$ROOT/bin"
REF="${WHISPER_CPP_REF:-master}"

if [ ! -d "$SRC" ]; then
  git clone --depth 1 --branch "$REF" https://github.com/ggml-org/whisper.cpp "$SRC"
fi

EXTRA=()
if [ "$(uname)" = "Darwin" ]; then EXTRA+=(-DGGML_METAL=ON); fi
cmake -S "$SRC" -B "$SRC/build" -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DWHISPER_BUILD_TESTS=OFF "${EXTRA[@]}"
cmake --build "$SRC/build" --config Release -j --target whisper-cli

mkdir -p "$BIN"
cp "$SRC/build/bin/whisper-cli" "$BIN/whisper-cli"
echo "✓ whisper-cli is ready at $BIN/whisper-cli"

if [ "${1:-}" != "" ]; then
  case "$(uname)" in
    Darwin) DATA="$HOME/Library/Application Support/akouo/models" ;;
    *) DATA="${XDG_CONFIG_HOME:-$HOME/.config}/akouo/models" ;;
  esac
  mkdir -p "$DATA"
  curl -L --fail -o "$DATA/ggml-$1.bin" "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-$1.bin"
  echo "✓ model $1 saved to $DATA"
fi
