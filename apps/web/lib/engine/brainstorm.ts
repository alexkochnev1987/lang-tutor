import type { Lexeme } from '../content/curriculum'
import { reviewFormatsForWord, wordsForFormat, WORD_FORMATS, type DailyWordList, type DailyWordQueue, type WordFormat } from './daily-words'

export const MIN_BRAINSTORM_WORDS = 4
export type BrainstormBatch = { words: Lexeme[]; reviewFormats: Record<string, WordFormat[]> }

/** Both entry points use the same eligibility, deduplication and minimum size. */
export function buildBrainstormBatch(queue: DailyWordQueue, vocabulary: ReadonlyMap<string, Lexeme>, preferred: readonly string[], list: DailyWordList, limit: number): BrainstormBatch {
  const eligible = new Set(wordsForFormat(queue, list, 'brainstorm'))
  const words = [...new Set(preferred)].filter(id => eligible.has(id)).flatMap(id => vocabulary.get(id) ?? []).slice(0, limit)
  if (!words.length) return { words: [], reviewFormats: {} }
  if (list === 'learn' && words.length < MIN_BRAINSTORM_WORDS) {
    const present = new Set(words.map(word => word.id))
    for (const id of wordsForFormat(queue, 'review', 'brainstorm')) {
      const word = vocabulary.get(id)
      if (!word || present.has(id)) continue
      words.push(word)
      present.add(id)
      if (words.length >= MIN_BRAINSTORM_WORDS) break
    }
  }
  if (words.length < MIN_BRAINSTORM_WORDS) return { words: [], reviewFormats: {} }
  const newIds = new Set(queue.learn)
  return { words, reviewFormats: Object.fromEntries(words.map(({ id }) => [id, newIds.has(id)
    ? [...WORD_FORMATS] : reviewFormatsForWord(queue, id).filter(format => format !== 'pronunciation')])) }
}

/** A word may appear again only after two distinct other words. */
export function isSpaced(wordId: string, history: readonly string[]): boolean {
  const previous = history.lastIndexOf(wordId)
  if (previous < 0) return true
  return new Set(history.slice(previous + 1)).size >= 2
}

/** If the last outstanding word is blocked, practise other batch words first. */
export function nextBrainstormStep<T extends { word: { id: string } }>(pending: readonly T[], history: readonly string[], filler: readonly T[]): { step: T; reinforcement: boolean } | null {
  if (!pending.length) return null
  const next = pending.find(item => isSpaced(item.word.id, history))
  if (next) return { step: next, reinforcement: false }
  const target = pending[0]!.word.id
  const other = filler.find(item => item.word.id !== target && isSpaced(item.word.id, history)
    && !history.slice(history.lastIndexOf(target) + 1).includes(item.word.id))
  return other ? { step: other, reinforcement: true } : null
}
