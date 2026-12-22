# akouo

**Private, local, multilingual voice dictation for your desktop.** Hold a key, speak, let go, and your words are typed wherever your cursor is: email, Slack, docs, the terminal, anything.

akouo is aTitan's private voice dictation app. By default nothing leaves your computer: your speech is turned into text by a model running on your own machine.

- **Dictate anywhere.** Hold **fn, control, option or cmd** (or any key you pick) to talk, or press **Ctrl/⌘ + Shift + Space** to start and stop hands-free. **Esc** cancels.
- **99 languages supported.** Works best in widely spoken languages; larger speech models do better in the rest. Auto-detects what you're speaking, or pin a language. Optionally translate into English (offline) or into any language (with AI cleanup).
- **Clean text, not raw transcripts.** Fillers ("um", "euh", "えーと"…) are removed, spacing and capitals fixed. Say "new line" or "new paragraph". Turn on AI cleanup to fix grammar, drop false starts and format lists.
- **Your choice of AI.** Apple Intelligence on your Mac, open-source models on your own computer (Qwen, Llama, Gemma, Mistral, DeepSeek via Ollama or LM Studio), or Claude, ChatGPT, Gemini, Grok, Perplexity, Mistral, DeepSeek, Groq and OpenRouter with your own API key. Keys are stored in your system keychain.
- **Transcription history.** Search, filter by language, copy, re-clean, see the original, export to Markdown, CSV or JSON.
- **Dictionary.** Custom vocabulary (names, brands, jargon) and replacements ("my email" → `you@company.com`).
- **Connections.** Use cloud speech-to-text (OpenAI or Groq with your key, or your own server) instead of the on-device engine, pick your AI model, and send every transcription to a webhook (Zapier, Make, n8n).
- **App in 7 languages.** English, Español, Français, Deutsch, Português, 日本語, 中文.
- **Mac, Windows and Linux.** Light and dark mode, tray icon, floating recording pill, start/stop sounds, launch at login.

## Download

- **Mac (Apple silicon):** [akouo-mac-apple-silicon.dmg](https://github.com/caydencolasse/akouo/releases/latest/download/akouo-mac-apple-silicon.dmg)
- **Windows:** [akouo-windows-setup.exe](https://github.com/caydencolasse/akouo/releases/latest/download/akouo-windows-setup.exe)

The installers aren't signed by Apple or Microsoft yet. On a Mac, the first time you open akouo, allow it in System Settings → Privacy & Security; on Windows, choose More info → Run anyway.

## Plans

The downloadable app has a Free plan (2,000 words and 10 silent dictations a week), **Pro** ($4.99 a month billed yearly, or $7.49 monthly) and **Ultra** ($9.99 a month billed yearly, or $12.49 monthly). Upgrade in Settings → Plans and Billing.

**Building akouo yourself from this repo is free, with everything unlocked.** Limits apply only to the official downloads, which are built with `MAIN_VITE_AKOUO_OFFICIAL=1`.

## Privacy and training data

Your dictations, audio, history and summaries stay on your computer. In the downloadable app, silent dictation clips (with what akouo read and your correction) are shared to train akouo's own lip-reading model, as the [Terms of Service](https://akouo-ai.vercel.app/terms#training) explain. Turn it off anytime in Settings → Data and Privacy. A copy you build from this source never shares anything.

## MCP

akouo can run an MCP server on your computer, so AI tools such as Claude, Claude Code and Cursor can read your daily summaries and search what you dictated. Turn it on in Settings → MCP and copy the setup for your app. It listens on `127.0.0.1` only and needs the access key shown there.

Website: the landing page and akouo's small server (sign-in codes, billing) live in [`site/`](site) and are deployed on Vercel.

## Quick start (from source)

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/caydencolasse/akouo.git
cd akouo
npm install
npm run dev
```

Then set up the akouo speech engine (one time). On a Mac the easiest way is `npm run app:mac` (below), which builds the engine into the app. On Windows or Linux run `npm run setup:engine` (needs `git`, `cmake` and a C++ compiler).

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
   speech-to-text: akouo speech engine on your computer   (or OpenAI / Groq / your own server)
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
| `training/` | Builds lip-reading training data for akouo's own silent dictation model, and the plan for training it ([read more](training/README.md)) |

**Your data** lives in the app's data folder (Settings → Open data folder): `settings.json`, `history.json`, downloaded models, and `secrets.json` with any API keys, encrypted with your system keychain. Audio is deleted right after transcription unless you turn on **Keep audio recordings**.

## Design

Simple and monochrome: a #f9f9f9 background, #1b1b1b text, #3f4142 for secondary text and #c3c3c3 for the quietest details, white cards and black pill buttons. DM Sans for the akouo name, titles and buttons; Inter for everything you read. Both fonts are bundled, so they work offline. The app icon is akouo's waveform mark on black-to-grey glass. A dark theme is in Settings. The layout adapts from small windows (the sidebar shrinks to icons) to large screens. All colours are tokens at the top of `src/renderer/src/styles.css`.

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
- Voice activity detection to trim silence before transcribing
- Bundled speech engine builds for Windows and Linux installers
- Auto-update via GitHub Releases

## License

MIT. akouo includes open-source components under their own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
