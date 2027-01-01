import { hashString, sentenceChoice, sentenceTyped, sentenceWrite, type Exercise } from '@polski/engine'
import pack from '../../../../content/pl-b1-ru/topic-revision-exercises.json'
import { revisionTopics } from '../content/topic-revision'
import type { Settings } from '../data/types'
import type { RuleSentences } from '../content/curriculum'

const topics: Record<string, RuleSentences> = pack.topics
type Format = Settings['grammarLessonFormats'][number]

function revisionExercise(day: number, index: number, mode: Format): Exercise | null {
  const topic = revisionTopics.find(t => t.dayNumber === day)
  const set = topics[day]
  if (!topic || !set) return null
  const rules = [topic.ruleIds[0]!]
  const id = 'revision.' + day + '.' + index
  if (mode === 'write') {
    const response = set.responses?.[index]
    return response ? sentenceWrite({ id, question: response.question, answers: response.answers,
      instruction: 'Napisz zdanie' }, rules) : null
  }
  const gap = set.gaps[index]
  if (!gap) return null
  const item = { id, sentence: gap.pl, baseForm: gap.lemma, answers: gap.answers, distractors: gap.distractors }
  return mode === 'choice' ? sentenceChoice(item, [], { seed: hashString(id) }, rules) : sentenceTyped(item, rules)
}

/** The supplement is intentionally independent of the existing indexed
 * corpus, so a saved historical question always resolves to its own prompt. */
export function revisionExercisesFor(day: number, settings: Pick<Settings, 'grammarExercisesPerDay' | 'grammarLessonFormats'>): Exercise[] {
  const set = topics[day]
  if (!set) return []
  const exercises: Exercise[] = []
  let gap = 0, written = 0
  while (exercises.length < settings.grammarExercisesPerDay) {
    let added = false
    for (const mode of settings.grammarLessonFormats) {
      if (exercises.length >= settings.grammarExercisesPerDay) break
      const ex = revisionExercise(day, mode === 'write' ? written++ : gap++, mode)
      if (ex) { exercises.push(ex); added = true }
    }
    if (!added) break
  }
  return exercises
}

export function restoreRevisionExercise(id: string): Exercise | null {
  const gap = /^ex\.sgap\.revision\.(\d+)\.(\d+)\.(choice|typed)$/.exec(id)
  if (gap) return revisionExercise(Number(gap[1]), Number(gap[2]), gap[3] as Format)
  const write = /^ex\.swrite\.revision\.(\d+)\.(\d+)$/.exec(id)
  return write ? revisionExercise(Number(write[1]), Number(write[2]), 'write') : null
}
