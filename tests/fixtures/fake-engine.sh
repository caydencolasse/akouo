#!/usr/bin/env bash
# Stand-in for the speech engine in tests: writes the JSON the real engine would.
[ "${1:-}" = "--version" ] && { echo "version: 0.0.0-test"; exit 0; }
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
