import { createContext, useContext } from 'react'
import { en, type StringKey } from './en'
import { de, es, fr, ja, pt, zh } from './others'

const TABLES: Record<string, Partial<Record<StringKey, string>>> = { en, es, fr, de, pt, ja, zh }

export type T = (key: StringKey, vars?: Record<string, string | number>) => string

export function makeT(lang: string): T {
  const table = TABLES[lang] ?? TABLES[lang.split('-')[0]] ?? en
  return (key, vars) => {
    let s = table[key] ?? en[key] ?? key
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v))
    return s
  }
}

export const I18n = createContext<T>(makeT('en'))
export const useT = () => useContext(I18n)
