// akouo's MCP server: lets AI tools (Claude, Cursor, ChatGPT agents…) read your daily summaries and
// dictations. It runs on this computer only (127.0.0.1) and needs the access key shown in
// Settings → MCP. Speaks MCP's "Streamable HTTP" transport with plain JSON replies.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { dayKey, entriesForDay, exportMarkdown } from '@shared/summary'
import { getHistory, getSecret, getSettings, getStats, setSecret } from './store'
import { makeSummary, summaryState } from './summary'
import { canUseMcp } from './billing'
import type { McpStatus } from '@shared/types'

export const MCP_PROTOCOL = '2025-06-18'
const SUPPORTED = ['2025-06-18', '2025-03-26', '2024-11-05']

export function mcpToken(): string {
  let t = getSecret('mcp-token')
  if (!t) {
    t = `akouo_${randomBytes(24).toString('base64url')}`
    setSecret('mcp-token', t)
  }
  return t
}

export function resetMcpToken(): string {
  setSecret('mcp-token', '')
  const t = mcpToken()
  restartMcp()
  return t
}

// ---------- Tools ----------
type Args = Record<string, unknown>
interface Tool {
  name: string
  title: string
  description: string
  inputSchema: Record<string, unknown>
  run: (a: Args) => Promise<string>
}

const DAY = { type: 'string', description: 'The day, as YYYY-MM-DD. Leave out for today.', pattern: '^\\d{4}-\\d{2}-\\d{2}$' }
const day = (a: Args) => (typeof a.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a.date) ? a.date : dayKey())
const limit = (a: Args, d: number) => Math.max(1, Math.min(200, Number(a.limit) || d))
const time = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

export const TOOLS: Tool[] = [
  {
    name: 'get_daily_summary',
    title: 'Daily summary',
    description: "Summary of everything the user dictated with akouo on a day: an overview, key points and to-dos, followed by each dictation with its time. Writes the summary first if it doesn't exist yet or is out of date.",
    inputSchema: { type: 'object', properties: { date: DAY }, additionalProperties: false },
    run: async (a) => {
      const d = day(a)
      const st = summaryState(d)
      if (!st.entryCount) return `Nothing was dictated on ${d}.`
      const summary = st.summary && !st.stale ? st.summary : await makeSummary(d)
      return exportMarkdown(summary, entriesForDay(getHistory(), d))
    }
  },
  {
    name: 'list_dictations',
    title: 'Dictations on a day',
    description: 'The things the user dictated on a day, newest first, with times.',
    inputSchema: { type: 'object', properties: { date: DAY, limit: { type: 'integer', minimum: 1, maximum: 200, description: 'At most this many (default 50).' } }, additionalProperties: false },
    run: async (a) => {
      const d = day(a)
      const list = entriesForDay(getHistory(), d).filter((e) => !e.error && e.text).slice(0, limit(a, 50))
      if (!list.length) return `Nothing was dictated on ${d}.`
      return list.map((e) => `- ${time(e.createdAt)}${e.engine === 'silent' ? ' (silent)' : ''}: ${e.text}`).join('\n')
    }
  },
  {
    name: 'search_dictations',
    title: 'Search dictations',
    description: 'Finds past dictations that contain some words (any day), newest first.',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string', minLength: 1, description: 'Words to look for.' }, limit: { type: 'integer', minimum: 1, maximum: 200, description: 'At most this many (default 20).' } },
      required: ['query'],
      additionalProperties: false
    },
    run: async (a) => {
      const words = String(a.query ?? '').toLowerCase().split(/\s+/).filter(Boolean)
      if (!words.length) return 'Give some words to search for.'
      const hits = getHistory()
        .filter((e) => !e.error && e.text && words.every((w) => e.text.toLowerCase().includes(w)))
        .slice(0, limit(a, 20))
      if (!hits.length) return 'No dictations contain those words.'
      return hits.map((e) => `- ${dayKey(e.createdAt)} ${time(e.createdAt)}: ${e.text}`).join('\n')
    }
  },
  {
    name: 'get_stats',
    title: 'Dictation stats',
    description: 'How much the user has dictated: words today and in total, minutes spoken, speaking speed and time saved.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    run: async () => {
      const s = getStats()
      return `Words today: ${s.wordsToday}\nWords in total: ${s.totalWords}\nDictations: ${s.totalEntries}\nMinutes spoken: ${s.minutesSpoken}\nAverage speed: ${s.avgWpm} words a minute\nTime saved: about ${s.minutesSaved} minutes`
    }
  }
]

// ---------- JSON-RPC ----------
type Msg = { jsonrpc: '2.0'; id?: string | number | null; method?: string; params?: Record<string, unknown> }
const ok = (id: Msg['id'], result: unknown) => ({ jsonrpc: '2.0', id, result })
const fail = (id: Msg['id'], code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } })

export async function handleRpc(msg: Msg): Promise<object | null> {
  if (msg?.jsonrpc !== '2.0' || typeof msg.method !== 'string') return fail(msg?.id, -32600, 'Invalid request')
  const isNotification = msg.id === undefined
  switch (msg.method) {
    case 'initialize': {
      const asked = String(msg.params?.protocolVersion ?? '')
      return ok(msg.id, {
        protocolVersion: SUPPORTED.includes(asked) ? asked : MCP_PROTOCOL,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'akouo', title: 'akouo', version: '1' },
        instructions: "akouo is the user's voice dictation app. Use get_daily_summary to see what they worked on and planned today, and search_dictations to find something they said."
      })
    }
    case 'ping':
      return ok(msg.id, {})
    case 'tools/list':
      return ok(msg.id, { tools: TOOLS.map(({ run: _r, ...t }) => t) })
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === msg.params?.name)
      if (!tool) return fail(msg.id, -32602, `Unknown tool: ${String(msg.params?.name)}`)
      try {
        const text = await tool.run((msg.params?.arguments as Args) ?? {})
        return ok(msg.id, { content: [{ type: 'text', text }], isError: false })
      } catch (e) {
        return ok(msg.id, { content: [{ type: 'text', text: (e as Error).message }], isError: true })
      }
    }
    default:
      if (isNotification) return null
      return fail(msg.id, -32601, `Method not found: ${msg.method}`)
  }
}

// ---------- HTTP ----------
let server: Server | null = null
let listening: { port: number } | null = null
let lastError = ''


export function mcpStatus(): McpStatus {
  const s = getSettings()
  const port = listening?.port ?? s.mcp.port
  return { enabled: s.mcp.enabled, running: !!listening, allowed: canUseMcp(), port, url: `http://127.0.0.1:${port}/mcp`, token: mcpToken(), error: lastError }
}

function authorized(req: IncomingMessage): boolean {
  const got = Buffer.from(String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, ''))
  const want = Buffer.from(mcpToken())
  return got.length === want.length && timingSafeEqual(got, want)
}

function send(res: ServerResponse, status: number, body?: unknown, extra: Record<string, string> = {}) {
  res.writeHead(status, { 'content-type': 'application/json', ...extra })
  res.end(body === undefined ? '' : JSON.stringify(body))
}

async function onRequest(req: IncomingMessage, res: ServerResponse) {
  // Only pages on this computer, and never a website in a browser, may call it.
  const origin = req.headers.origin
  if (origin && !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) return send(res, 403, fail(null, -32000, 'Origin not allowed'))
  const path = (req.url ?? '').split('?')[0]
  if (path !== '/mcp') return send(res, 404, { error: 'Not found. The MCP address ends in /mcp.' })
  if (!authorized(req)) return send(res, 401, fail(null, -32001, 'Missing or wrong akouo access key'), { 'www-authenticate': 'Bearer' })
  if (!canUseMcp()) return send(res, 403, fail(null, -32002, 'The MCP connection is part of akouo Pro and Ultra.'))
  if (req.method === 'GET') return send(res, 405, undefined, { allow: 'POST, DELETE' }) // no server-sent stream
  if (req.method === 'DELETE') return send(res, 200)
  if (req.method !== 'POST') return send(res, 405, undefined, { allow: 'POST, DELETE' })

  let raw = ''
  for await (const chunk of req) {
    raw += chunk
    if (raw.length > 1_000_000) return send(res, 413, fail(null, -32600, 'Request too large'))
  }
  let body: Msg | Msg[]
  try {
    body = JSON.parse(raw)
  } catch {
    return send(res, 400, fail(null, -32700, 'Parse error'))
  }
  const msgs = Array.isArray(body) ? body : [body]
  const replies = (await Promise.all(msgs.map(handleRpc))).filter((r): r is object => r !== null)
  if (!replies.length) return send(res, 202)
  send(res, 200, Array.isArray(body) ? replies : replies[0])
}

export function startMcp(): void {
  const s = getSettings()
  if (!s.mcp.enabled || server) return
  lastError = ''
  const srv = createServer((req, res) => {
    onRequest(req, res).catch((e) => send(res, 500, fail(null, -32603, (e as Error).message)))
  })
  srv.on('error', (e: NodeJS.ErrnoException) => {
    lastError = e.code === 'EADDRINUSE' ? `Port ${s.mcp.port} is already in use. Pick another port.` : e.message
    console.warn('[mcp]', lastError)
    server = null
    listening = null
  })
  srv.listen(s.mcp.port, '127.0.0.1', () => {
    listening = { port: s.mcp.port }
    console.log(`[mcp] listening on http://127.0.0.1:${s.mcp.port}/mcp`)
  })
  server = srv
}

export function stopMcp(): void {
  server?.close()
  server = null
  listening = null
}

export function restartMcp(): void {
  stopMcp()
  startMcp()
}
