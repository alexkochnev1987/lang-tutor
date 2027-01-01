import pack from '../../../../content/pl-b1-ru/topic-revision.json'
import extraVocabulary from '../../../../content/pl-b1-ru/topic-revision-vocabulary.json'
import type { CurriculumDay, Lexeme } from './curriculum'
import type { LessonSessionRow, Settings } from '../data/types'

export interface RevisionTopic {
  dayNumber: number
  title: string
  themeRu: string
  ruleIds: string[]
  lexemeIds: string[]
  summaryRu: string
  summaryPl: string | null
  examples: {pl: string; gloss: string}[]
  expectedOutcome?: string
}
export const revisionTopics: readonly RevisionTopic[] = pack.topics
export const revisionVocabulary = extraVocabulary.items as Lexeme[]

export function nextRevisionTopic(settings: Pick<Settings, 'topicRevision'>, sessions: readonly Pick<LessonSessionRow, 'kind' | 'dayNumber' | 'completedAt'>[]): RevisionTopic | undefined {
  if (!settings.topicRevision) return undefined
  const completed = new Set(sessions.filter(s => s.kind === 'topic-revision' && s.completedAt).map(s => s.dayNumber))
  return revisionTopics.find(topic => !completed.has(topic.dayNumber))
}

export function revisionDay(base: CurriculumDay, topic: RevisionTopic): CurriculumDay {
  return {
    ...base, day: topic.dayNumber, kind: 'new', topic: topic.title, phaseTitle: 'A2+',
    themeRu: topic.themeRu, grammarRuleIds: topic.ruleIds, lexemeIds: topic.lexemeIds,
    reviewRuleIds: [], isNewRule: false, newWordCount: topic.lexemeIds.length,
    examFocus: 'reading', timeBudgetSec: { ...base.timeBudgetSec, exam: 0 },
    expectedOutcome: topic.expectedOutcome ?? 'Употреблять формы множественного числа в контексте.',
  }
}

export function topicWords(topic: RevisionTopic, vocabulary: ReadonlyMap<string, Lexeme>): string[] {
  return topic.lexemeIds.filter(id => vocabulary.has(id))
}

/** Keep previously assigned topic vocabulary at the front until learned, even
 * after grammar completion. Known and already scheduled words are excluded by
 * the shared queue, not by a second set of progress flags. */
export function revisionWordPriority(settings: Pick<Settings, 'topicRevision'>, sessions: readonly Pick<LessonSessionRow, 'kind' | 'dayNumber' | 'completedAt'>[], vocabulary: ReadonlyMap<string, Lexeme>): string[] {
  if (!settings.topicRevision) return []
  const completed = new Set(sessions.filter(s => s.kind === 'topic-revision' && s.completedAt).map(s => s.dayNumber))
  const next = nextRevisionTopic(settings, sessions)
  const included = [...(next ? [next] : []), ...revisionTopics.filter(t => completed.has(t.dayNumber))]
  return [...new Set(included.flatMap(t => topicWords(t, vocabulary)))]
}
