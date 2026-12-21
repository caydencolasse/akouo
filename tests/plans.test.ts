import { describe, expect, it, vi } from 'vitest'
import { PLANS, countWords, findPromo, priceKey, promoProblem, weekKey } from '../src/shared/plans'
import { sampleEvenly, silentModel } from '../src/shared/silentModels'

describe('plans and codes', () => {
  it('has the agreed prices', () => {
    expect(PLANS.pro.monthly).toBe(7.49)
    expect(PLANS.pro.annualPerMonth).toBe(4.99)
    expect(PLANS.ultra.monthly).toBe(12.49)
    expect(PLANS.ultra.annualPerMonth).toBe(9.99)
    expect(priceKey('ultra', 'year')).toBe('akouo_ultra_year')
  })
  it('knows the three codes, in any case', () => {
    expect(findPromo('silent')?.trialDays).toBe(30)
    expect(findPromo(' Friend ')?.code).toBe('FRIEND')
    expect(findPromo('AUDIOMERSE')?.plans).toEqual(['ultra'])
    expect(findPromo('NOPE')).toBeNull()
  })
  it('checks which plan and billing a code fits', () => {
    expect(promoProblem(findPromo('AUDIOMERSE')!, 'pro', 'month')).toMatch(/Ultra/)
    expect(promoProblem(findPromo('AUDIOMERSE')!, 'ultra', 'month')).toBeNull()
    expect(promoProblem(findPromo('SILENT')!, 'pro', 'year')).toMatch(/monthly/)
    expect(promoProblem(findPromo('FRIEND')!, 'ultra', 'year')).toBeNull()
  })
  it('counts weeks from Monday and words by spaces', () => {
    expect(weekKey(new Date(2026, 11, 23).getTime())).toBe('2026-12-21') // Wednesday
    expect(weekKey(new Date(2026, 11, 21, 0, 5).getTime())).toBe('2026-12-21') // Monday
    expect(weekKey(new Date(2026, 11, 27, 23).getTime())).toBe('2026-12-21') // Sunday
    expect(countWords('  hello there,  world ')).toBe(3)
    expect(countWords('')).toBe(0)
  })
})

describe('silent dictation models', () => {
  it('falls back to Astra and spreads frames evenly', () => {
    expect(silentModel('unknown').id).toBe('gpt-6.3-astra')
    expect(silentModel('claude-opus-5-5').input).toBe('frames')
    const picked = sampleEvenly(Array.from({ length: 300 }, (_, i) => i), 60)
    expect(picked).toHaveLength(60)
    expect(picked[0]).toBe(0)
    expect(picked[59]).toBe(299)
    expect(sampleEvenly([1, 2], 60)).toEqual([1, 2])
  })
})
