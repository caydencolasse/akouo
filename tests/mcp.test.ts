import { describe, expect, it, vi } from 'vitest'

const history = [
  { id: '1', createdAt: new Date(2026, 11, 21, 9, 30).getTime(), text: 'Email Priya about the CES booth', rawText: '', language: 'en', durationMs: 1, processingMs: 1, engine: 'local', model: 'x', cleanup: 'basic', pasted: true },
  { id: '2', createdAt: new Date(2026, 11, 21, 11).getTime(), text: 'Ship the Windows fix', rawText: '', language: 'en', durationMs: 1, processingMs: 1, engine: 'silent', model: 'x', cleanup: 'basic', pasted: true }
]
vi.mock('../src/main/store', () => ({
  getHistory: () => history,
  getSecret: () => 'akouo_test',
  setSecret: () => {},
  getSettings: () => ({ mcp: { enabled: true, port: 47821 } }),
  getStats: () => ({ wordsToday: 10, totalWords: 100, totalEntries: 2, minutesSpoken: 1, avgWpm: 120, minutesSaved: 3 })
}))
vi.mock('../src/main/summary', () => ({
  summaryState: () => ({ day: '2026-12-21', entryCount: 2, stale: false, summary: { day: '2026-12-21', createdAt: 0, entryCount: 2, wordCount: 10, markdown: '## Overview\nBusy day.', source: 'ai', provider: 'Claude' } }),
  makeSummary: async () => { throw new Error('should not be called') }
}))
vi.mock('../src/main/billing', () => ({ canUseMcp: () => true }))

import { TOOLS, handleRpc } from '../src/main/mcp'

describe('akouo MCP server', () => {
  it('answers initialize with the protocol it was asked for', async () => {
    const r = (await handleRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } })) as any
    expect(r.result.protocolVersion).toBe('2025-03-26')
    expect(r.result.capabilities.tools).toBeTruthy()
    expect(r.result.serverInfo.name).toBe('akouo')
  })
  it('lists its tools without their code', async () => {
    const r = (await handleRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' })) as any
    expect(r.result.tools.map((t: any) => t.name)).toEqual(TOOLS.map((t) => t.name))
    expect(r.result.tools[0].run).toBeUndefined()
    expect(r.result.tools[0].inputSchema.type).toBe('object')
  })
  it('returns the daily summary and searches', async () => {
    const s = (await handleRpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_daily_summary', arguments: { date: '2026-12-21' } } })) as any
    expect(s.result.isError).toBe(false)
    expect(s.result.content[0].text).toContain('Busy day.')
    expect(s.result.content[0].text).toContain('Email Priya')
    const q = (await handleRpc({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'search_dictations', arguments: { query: 'windows' } } })) as any
    expect(q.result.content[0].text).toContain('Ship the Windows fix')
    expect(q.result.content[0].text).not.toContain('Priya')
  })
  it('ignores notifications and rejects unknown methods', async () => {
    expect(await handleRpc({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull()
    const r = (await handleRpc({ jsonrpc: '2.0', id: 5, method: 'nope' })) as any
    expect(r.error.code).toBe(-32601)
  })
})
