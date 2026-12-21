import { useEffect, useState } from 'react'
import type { McpStatus } from '@shared/types'
import { useApp } from '../state'
import { Group, Section, type SettingsSection } from '../pages/Settings'
import { Icon } from './Icon'
import { Notice, Row, Toggle } from './ui'

type Client = 'claude' | 'claudeCode' | 'cursor' | 'other'
const CLIENTS: { id: Client; name: string; how: string }[] = [
  { id: 'claude', name: 'Claude', how: 'Claude app → Settings → Developer → Edit Config. Paste this into claude_desktop_config.json, save, and restart Claude.' },
  { id: 'claudeCode', name: 'Claude Code', how: 'Run this once in a terminal.' },
  { id: 'cursor', name: 'Cursor', how: 'Cursor → Settings → MCP → Add new server, or paste into ~/.cursor/mcp.json.' },
  { id: 'other', name: 'Other apps', how: 'Any MCP app that runs on this computer: add a "Streamable HTTP" server with this address and header.' }
]

function snippet(client: Client, s: McpStatus): string {
  const header = `Authorization: Bearer ${s.token}`
  switch (client) {
    case 'claude':
      return JSON.stringify({ mcpServers: { akouo: { command: 'npx', args: ['-y', 'mcp-remote', s.url, '--header', header] } } }, null, 2)
    case 'claudeCode':
      return `claude mcp add --transport http akouo ${s.url} --header "${header}"`
    case 'cursor':
      return JSON.stringify({ mcpServers: { akouo: { url: s.url, headers: { Authorization: `Bearer ${s.token}` } } } }, null, 2)
    default:
      return `Address: ${s.url}\nHeader:  ${header}`
  }
}

const TOOLS = [
  ['get_daily_summary', 'Your summary for a day: overview, key points, to-dos, and everything you said'],
  ['list_dictations', 'What you dictated on a day, with times'],
  ['search_dictations', 'Finds something you said, any day'],
  ['get_stats', 'Words dictated, time spoken and time saved']
]

export function McpSection({ go }: { go: (s: SettingsSection) => void }) {
  const { settings: s, update } = useApp()
  const [st, setSt] = useState<McpStatus | null>(null)
  const [client, setClient] = useState<Client>('claude')
  const [copied, setCopied] = useState(false)
  const [show, setShow] = useState(false)
  const refresh = () => window.akouo.mcp.status().then(setSt)
  useEffect(() => {
    void refresh()
    const t = setInterval(refresh, 1500)
    return () => clearInterval(t)
  }, [])
  if (!st) return null
  const text = snippet(client, st)
  const hidden = show ? text : text.split(st.token).join('akouo_••••••••••••')

  return (
    <Section title="MCP" subtitle="Connect akouo to your AI tools, so agents like Claude can read your daily summaries and what you dictated. It runs on this computer only, and only apps you give the access key to can use it.">
      {!st.allowed && (
        <Notice kind="info">
          The MCP connection is part of Pro and Ultra.{' '}
          <button className="link" onClick={() => go('billing')}>
            See plans
          </button>
        </Notice>
      )}
      <Group>
        <Row label="Turn on the akouo MCP server" hint={st.running ? `Running at ${st.url}` : st.error || 'Off'}>
          <Toggle checked={s.mcp.enabled} onChange={(enabled) => update({ mcp: { ...s.mcp, enabled } }).then(() => setTimeout(refresh, 300))} />
        </Row>
        <Row label="Port" hint="Change it only if another app already uses this one.">
          <input
            className="port-input"
            type="number"
            min={1024}
            max={65535}
            defaultValue={s.mcp.port}
            onBlur={(e) => {
              const port = Math.round(Number(e.target.value))
              if (port >= 1024 && port <= 65535 && port !== s.mcp.port) void update({ mcp: { ...s.mcp, port } }).then(() => setTimeout(refresh, 300))
            }}
            aria-label="Port"
          />
        </Row>
      </Group>

      {s.mcp.enabled && (
        <Group title="Connect an app">
          <div className="segmented wide" role="tablist" aria-label="App">
            {CLIENTS.map((c) => (
              <button key={c.id} role="tab" aria-selected={client === c.id} className={client === c.id ? 'on' : ''} onClick={() => setClient(c.id)}>
                {c.name}
              </button>
            ))}
          </div>
          <p className="muted small mcp-how">{CLIENTS.find((c) => c.id === client)!.how}</p>
          <pre className="code-block">{hidden}</pre>
          <div className="button-row">
            <button
              className="btn small"
              onClick={() => {
                void window.akouo.app.copy(text)
                setCopied(true)
                setTimeout(() => setCopied(false), 1500)
              }}
            >
              <Icon name={copied ? 'check' : 'copy'} size={15} /> {copied ? 'Copied' : 'Copy'}
            </button>
            <button className="btn ghost small" onClick={() => setShow(!show)}>
              {show ? 'Hide key' : 'Show key'}
            </button>
            <button className="btn ghost small" onClick={() => window.akouo.mcp.resetToken().then(setSt)}>
              New access key
            </button>
          </div>
          <p className="muted small">The access key works like a password. Making a new one disconnects every app that has the old key.</p>
        </Group>
      )}

      <Group title="What AI tools can do">
        {TOOLS.map(([name, desc]) => (
          <Row key={name} label={name} hint={desc}>
            <span className="chip">read only</span>
          </Row>
        ))}
      </Group>
    </Section>
  )
}
