#!/usr/bin/env bash
# Stand-in for whisper-cli in tests: records its arguments and writes the JSON whisper.cpp would.
[ "${1:-}" = "--version" ] && { echo "whisper.cpp version: 0.0.0-test"; exit 0; }
out=""; lang="en"
while [ $# -gt 0 ]; do
  case "$1" in
    -of) out="$2"; shift ;;
    -l) lang="$2"; shift ;;
  esac
  shift
done
[ -z "$out" ] && exit 1
[ "$lang" = "auto" ] && lang="es"
printf '{"result":{"language":"%s"},"transcription":[{"text":" hola,"},{"text":" um, ¿qué tal?"}]}' "$lang" > "$out.json"
