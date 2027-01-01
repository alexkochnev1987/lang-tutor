import type { Exercise } from '@polski/engine'
import { exercisesForWord } from './exercises'
import type { Lexeme } from '@/lib/content/curriculum'

export type WordStudyStep =
  | { kind: 'word-intro'; word: Lexeme }
  | { kind: 'exercise'; word: Lexeme; ex: Exercise }

export type WordExerciseStep = Extract<WordStudyStep, { kind: 'exercise' }>

/** Максимум дополнительных показов одного ошибочного этапа. */
export const WORD_STAGE_RETRY_LIMIT = 2

export function oneAttemptWordSteps(steps: WordStudyStep[]): WordStudyStep[] {
  return steps.map((step) => step.kind === 'exercise'
    ? { ...step, ex: { ...step.ex, attemptsAllowed: 1 } }
    : step)
}

export function wordExerciseSteps(
  word: Lexeme, pool: readonly Lexeme[], prefix = '',
): WordExerciseStep[] {
  return oneAttemptWordSteps(buildWordStudySteps([word], pool, prefix))
    .filter((step): step is WordExerciseStep => step.kind === 'exercise')
}

export function wordStageRetryPrefix(
  basePrefix: string, wordId: string, stageIndex: number, round: number,
): string {
  return `${basePrefix}retry:${round}:${wordId}:${stageIndex}:`
}

/** Создаёт только один повторный этап, не весь цикл слова. */
export function buildWordStageRetryStep(
  word: Lexeme,
  pool: readonly Lexeme[],
  basePrefix: string,
  stageIndex: number,
  round: number,
): WordExerciseStep | null {
  const step = wordExerciseSteps(
    word,
    pool,
    wordStageRetryPrefix(basePrefix, word.id, stageIndex, round),
  )[stageIndex]
  return step ?? null
}

/**
 * Строит один последовательный набор слов.
 *
 * Для каждого слова есть пять этапов:
 * карточка → слово/перевод → перевод/слово → сборка → аудио-ввод.
 * Карточки и задания идут по кругу. При пропусках и повторах
 * расстояние между словами поддерживает общий планировщик Brainstorm.
 */
export function buildWordStudySteps(
  words: readonly Lexeme[],
  pool: readonly Lexeme[],
  exerciseIdPrefix = '',
): WordStudyStep[] {
  const unique = [...new Map(words.map(word => [word.id, word])).values()]
  const exercises = unique.map(word => exercisesForWord(word, [...pool]).map(ex => ({
    kind: 'exercise' as const, word, ex: { ...ex, id: `${exerciseIdPrefix}${ex.id}` },
  })))
  return [
    ...unique.map(word => ({ kind: 'word-intro' as const, word })),
    ...Array.from({ length: 4 }, (_, index) => exercises.flatMap(queue => queue[index] ?? [])).flat(),
  ]
}

export function wordExerciseIds(
  steps: readonly WordStudyStep[],
): Map<string, string[]> {
  const result = new Map<string, string[]>()
  for (const step of steps) {
    if (step.kind !== 'exercise' || !step.ex.lexemeId) continue
    const ids = result.get(step.ex.lexemeId) ?? []
    ids.push(step.ex.id)
    result.set(step.ex.lexemeId, ids)
  }
  return result
}
