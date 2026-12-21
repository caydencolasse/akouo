// Learning from corrections: compares what akouo wrote with what you changed it to.

const COMMON = new Set(
  'the a an and or but to of in on at for with from by is are was were be been it this that these those i you he she we they me my your our their not no yes do did done have has had can could will would should may might just so if then than also very really'.split(' ')
)

function words(text: string): string[] {
  return text.match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*[\p{L}\p{N}]|[\p{L}\p{N}]/gu) ?? []
}

// Names and terms worth teaching akouo: words you added that weren't in its text, kept only when they
// look like names, brands or jargon (a capital letter after the first, a capitalised word mid-sentence,
// letters mixed with digits), so ordinary typo fixes don't fill the dictionary.
export function learnedTerms(original: string, corrected: string): string[] {
  const before = new Set(words(original)) // exact spellings akouo already wrote
  const out: string[] = []
  const sentenceStart = new Set<number>()
  corrected.replace(/(^|[.!?]\s+)(\S)/g, (m, _p, _c, offset: number) => {
    sentenceStart.add(offset + m.length - 1)
    return m
  })
  const re = /[\p{L}\p{N}][\p{L}\p{N}'’.-]*[\p{L}\p{N}]|[\p{L}\p{N}]/gu
  let m: RegExpExecArray | null
  while ((m = re.exec(corrected))) {
    const w = m[0].replace(/[.’']+$/, '')
    const lower = w.toLowerCase()
    if (w.length < 2 || before.has(w) || COMMON.has(lower) || out.some((o) => o.toLowerCase() === lower)) continue
    const innerCap = /\p{Ll}\p{Lu}/u.test(w) || /^\p{Lu}{2,}$/u.test(w)
    const capitalised = /^\p{Lu}/u.test(w) && !sentenceStart.has(m.index)
    const mixed = /\p{L}/u.test(w) && /\p{N}/u.test(w)
    if (innerCap || capitalised || mixed) out.push(w)
  }
  return out
}
