import { execFile } from 'node:child_process'
import { clipboard } from 'electron'
import { uiohook } from './native'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function run(cmd: string, args: string[]): Promise<boolean> {
  return new Promise((resolve) => execFile(cmd, args, { timeout: 4000, windowsHide: true }, (err) => resolve(!err)))
}

async function sendPasteKeystroke(): Promise<boolean> {
  const hook = uiohook()
  if (hook && !(process.platform === 'linux' && process.env.WAYLAND_DISPLAY)) {
    try {
      const { uIOhook, UiohookKey } = hook
      const modifier = process.platform === 'darwin' ? UiohookKey.Meta : UiohookKey.Ctrl
      uIOhook.keyTap(UiohookKey.V, [modifier])
      return true
    } catch {
      /* fall through to OS commands */
    }
  }
  switch (process.platform) {
    case 'darwin':
      return run('osascript', ['-e', 'tell application "System Events" to keystroke "v" using command down'])
    case 'win32':
      return run('powershell', ['-NoProfile', '-Command', '(New-Object -ComObject WScript.Shell).SendKeys("^v")'])
    default:
      return (
        (await run('wtype', ['-M', 'ctrl', 'v', '-m', 'ctrl'])) ||
        (await run('ydotool', ['key', '29:1', '47:1', '47:0', '29:0'])) ||
        (await run('xdotool', ['key', '--clearmodifiers', 'ctrl+v']))
      )
  }
}

async function sendEnter(): Promise<void> {
  const hook = uiohook()
  if (hook) {
    try {
      hook.uIOhook.keyTap(hook.UiohookKey.Enter)
      return
    } catch {
      /* ignore */
    }
  }
  if (process.platform === 'darwin') await run('osascript', ['-e', 'tell application "System Events" to key code 36'])
  else if (process.platform === 'win32') await run('powershell', ['-NoProfile', '-Command', '(New-Object -ComObject WScript.Shell).SendKeys("~")'])
  else await run('xdotool', ['key', 'Return'])
}

// Puts text where the cursor is: copy to clipboard, press paste, then put the old clipboard back.
export async function pasteText(text: string, opts: { restoreClipboard: boolean; pressEnter: boolean }): Promise<boolean> {
  const previous = await clipboard.readText()
  await clipboard.writeText(text)
  await sleep(40)
  const ok = await sendPasteKeystroke()
  if (ok && opts.pressEnter) {
    await sleep(80)
    await sendEnter()
  }
  if (ok && opts.restoreClipboard) {
    await sleep(600) // give the target app time to read the clipboard
    if ((await clipboard.readText()) === text) await clipboard.writeText(previous)
  }
  return ok
}
