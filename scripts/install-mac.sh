#!/usr/bin/env bash
# Builds akouo as a normal Mac app, puts it in /Applications and opens it.
# Run it again any time after pulling new code to update the installed app.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [ "$(uname)" != "Darwin" ]; then echo "This installer is for Mac. On Windows or Linux run: npm run dist"; exit 1; fi

echo "› Installing building blocks…"
npm install --no-audit --no-fund
node node_modules/electron/install.js >/dev/null 2>&1 || true

mkdir -p bin
if [ ! -x bin/whisper-cli ]; then
  if command -v cmake >/dev/null; then
    echo "› Building the speech engine into the app (one time, a few minutes)…"
    bash scripts/setup-whisper.sh || echo "  Couldn't build it; akouo will use the Homebrew copy (brew install whisper-cpp)."
  else
    echo "  Tip: run 'brew install cmake' and re-run this to bundle the speech engine inside the app."
    echo "  For now akouo will use the Homebrew copy (brew install whisper-cpp)."
  fi
fi
bash scripts/setup-apple.sh || echo "  Apple Intelligence helper skipped (needs macOS 26 and Xcode)."

echo "› Building akouo.app…"
npx electron-vite build
ARCH="$(uname -m)"; [ "$ARCH" = "x86_64" ] && ARCH="x64"
npx electron-builder --mac dir --"$ARCH" --publish never

APP="$(ls -d dist/mac*/akouo.app | head -1)"
echo "› Installing to /Applications…"
osascript -e 'tell application "akouo" to quit' >/dev/null 2>&1 || true
sleep 1
rm -rf /Applications/akouo.app
cp -R "$APP" /Applications/
open /Applications/akouo.app
echo "✓ akouo is installed. Open it from Launchpad, Spotlight (⌘ Space, type akouo) or drag it to your Dock."
