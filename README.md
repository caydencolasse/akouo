# Akouo

**Private, local, multilingual voice dictation for your desktop.** Hold a key, speak, let go, and your words are typed wherever your cursor is: email, Slack, docs, the terminal, anything.

akouo is aTitan's private voice dictation app. By default nothing leaves your computer: your speech is turned into text by a model running on your own machine.

- **Dictate anywhere.** Hold **Right Alt / Right Option** to talk, or press **Ctrl/⌘ + Shift + Space** to start and stop hands-free. **Esc** cancels.
- **99 languages.** Auto-detects what you're speaking, or pin a language. Optionally translate into English (offline) or into any language (with AI cleanup).
- **Clean text, not raw transcripts.** Fillers ("um", "euh", "えーと"…) are removed, spacing and capitals fixed. Say "new line" or "new paragraph". Turn on AI cleanup to fix grammar, drop false starts and format lists.
- **Your choice of AI.** Apple Intelligence on your Mac, open-source models on your own computer (Qwen, Llama, Gemma, Mistral, DeepSeek via Ollama or LM Studio), or Claude, ChatGPT, Gemini, Grok, Groq and OpenRouter with your own API key. Keys are stored in your system keychain.
- **Transcription history.** Search, filter by language, copy, re-clean, see the original, export to Markdown, CSV or JSON.
- **Dictionary.** Custom vocabulary (names, brands, jargon) and replacements ("my email" → `you@company.com`).
- **Connections.** Use cloud speech-to-text (OpenAI or Groq with your key, or your own server) instead of the on-device engine, pick your AI model, and send every transcription to a webhook (Zapier, Make, n8n).
- **App in 7 languages.** English, Español, Français, Deutsch, Português, 日本語, 中文.
- **Mac, Windows and Linux.** Light and dark mode, tray icon, floating recording pill, start/stop sounds, launch at login.

## Quick start

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/caydencolasse/akouo.git
cd akouo
npm install
npm run dev
```

Then install the speech engine (one time):

| Computer | How |
| --- | --- |
| Mac | `brew install whisper-cpp` (or `npm run setup:whisper` to build it into the app folder) |
| Windows | Download `whisper-bin-x64.zip` from the [whisper.cpp releases](https://github.com/ggml-org/whisper.cpp/releases), unzip, and in **akouo → Models** click **whisper-cli…** and pick `whisper-cli.exe` |
| Linux | `npm run setup:whisper` (needs `git`, `cmake` and `build-essential`) |

Open **Models** and download a model. **Base** (142 MB) is fast and a good first try; **Large v3 Turbo (compressed)** (574 MB) is the most accurate multilingual choice for everyday use.

**Apple Intelligence (optional, Mac).** On macOS 26 or later with Apple Intelligence turned on, run `npm run setup:apple` once, then pick **Apple Intelligence** in **Connections → AI cleanup**.

**Permissions on a Mac.** Allow **Microphone** when asked, and add akouo (or your Terminal while developing) under **System Settings → Privacy & Security → Accessibility** so it can paste and hear the hold-to-talk key. The Home page shows a checklist with a **Fix** button for each.

### Install it as a Mac app

```bash
npm run app:mac
```

This builds akouo, puts it in your **Applications** folder and opens it. From then on, open it like any app: Launchpad, Spotlight (⌘ Space, type "akouo"), or drag it to your Dock. Run the same command after `git pull` to update it. If you have `cmake` (`brew install cmake`), the speech engine is built into the app so it doesn't need Homebrew.

Because each build is a new copy, macOS may ask again for **Microphone** and **Accessibility** after an update. In **System Settings → Privacy & Security → Accessibility**, remove the old akouo entry and add the new one.

### Installers for other people

```bash
npm run dist:mac        # or dist:win / dist:linux
```

Installers land in `dist/`. GitHub also builds the Mac installer on every push (Actions → Build Mac app → Artifacts), and attaches it to a Release when you push a version tag like `v0.2.0`. Before sharing widely, sign it with an Apple Developer ID (set `mac.identity` in `electron-builder.yml`) so Mac users don't see an "unidentified developer" warning. The Windows installer adds a desktop shortcut.

## How it works

```
 hold key ──▶ floating pill records the mic (16 kHz WAV)
                    │
                    ▼
   speech-to-text: whisper.cpp on your computer   (or any OpenAI-compatible server)
                    │  text + detected language
                    ▼
   cleanup: offline rules ─▶ optional AI model (Apple / open-source / Claude, ChatGPT, Gemini, Grok…)
                    │  dictionary, voice commands, translation
                    ▼
   paste at your cursor · save to history · optional webhook
```

| Folder | What's in it |
| --- | --- |
| `src/main/` | The background app: hotkeys (`hotkeys.ts`), the dictation pipeline (`dictation.ts`), speech engines (`transcribe/`), cleanup (`cleanup.ts`), pasting (`paste.ts`), model downloads (`models.ts`), saved data (`store.ts`) |
| `src/preload/` | The safe bridge between the UI and the background app |
| `src/renderer/` | The UI (React): Home, History, Dictionary, Models, Connections, Settings, and the recording pill (`overlay.tsx`, `recorder.ts`) |
| `src/shared/` | Code used on both sides: settings, languages, model list, text cleanup, WAV encoding |
| `tests/` | Unit tests (`npm test`) |

**Your data** lives in the app's data folder (Settings → Open data folder): `settings.json`, `history.json`, downloaded models, and `secrets.json` with any API keys, encrypted with your system keychain. Audio is deleted right after transcription unless you turn on **Keep audio recordings**.

## Design

The UI follows the connectR PRO portal so akouo feels like part of the aTitan family: a dark-first near-black canvas, borderless graphite cards, one brand-blue accent (#3A5AE0, always with white text), pill buttons, a floating glass sidebar over soft blue, coral and teal ambient light, and soft-tinted status pills. A light theme is in Settings. Type is DM Sans throughout, bundled with the app so it works offline. All colours are tokens at the top of `src/renderer/src/styles.css`.

## Development

```bash
npm run dev        # run with live reload
npm test           # unit tests
npm run typecheck  # type check everything
npm run build      # production build into out/
```

## Roadmap ideas

- Edit mode: highlight text and say "make this shorter" or "turn this into bullets"
- Per-app styles (casual in Slack, formal in email) using the focused app's name
- Streaming transcription so words appear while you speak
- Voice activity detection (whisper.cpp `--vad`) to trim silence
- Bundled whisper.cpp builds in CI for one-click installs on every platform
- Auto-update via GitHub Releases

## License

MIT
