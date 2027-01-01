import { describe, expect, it } from 'vitest'
import { buildBrainstormBatch, isSpaced, nextBrainstormStep } from '../../../apps/web/lib/engine/brainstorm.ts'

const words = ['a','b','c','d','e'].map(id => ({ id, lemma: id }))
const vocabulary = new Map(words.map(word => [word.id, word]))
const makeQueue = (learn, review) => ({ day: '2027-01-01', learn, review, practicedToday: 0,
  reviewByFormat: { translation: review, reverse: [], writing: [], listening: [], pronunciation: [] } })
const item = id => ({ word: { id } })

describe('shared brainstorm scheduling', () => {
  it('fills only to four with outstanding review skills', () => {
    const batch = buildBrainstormBatch(makeQueue(['a','b'], ['c','d','e']), vocabulary, ['b','a','a'], 'learn', 2)
    expect(batch.words.map(word => word.id)).toEqual(['b','a','c','d'])
    expect(batch.reviewFormats.b).toEqual(['translation','reverse','writing','listening'])
    expect(batch.reviewFormats.c).toEqual(['translation'])
  })
  it('does not make a short batch, or introduce new words in review mode', () => {
    expect(buildBrainstormBatch(makeQueue(['a'], ['c','d']), vocabulary, ['a'], 'learn', 4).words).toEqual([])
    expect(buildBrainstormBatch(makeQueue(['a','b'], ['c','d']), vocabulary, ['c','d'], 'review', 5).words).toEqual([])
    expect(buildBrainstormBatch(makeQueue(['a'], ['c','d','e','b']), vocabulary, ['c','d','e','b'], 'learn', 0).words).toEqual([])
  })
  it('requires two distinct other words', () => {
    expect(isSpaced('a', ['a','b','b'])).toBe(false)
    expect(isSpaced('a', ['a','b','c'])).toBe(true)
  })
  it('prioritizes an error as soon as the spacing condition is met', () => {
    const pending = ['a','b','c','d'].map(item)
    const first = nextBrainstormStep(pending, ['a'], [])
    expect(first.step.word.id).toBe('b')
    expect(nextBrainstormStep([item('a'),item('c'),item('d')], ['a','b'], []).step.word.id).toBe('c')
    expect(nextBrainstormStep([item('a'),item('d')], ['a','b','c'], []).step.word.id).toBe('a')
  })
  it('spaces the final retry using previously answered words, without counting duplicate reviews', () => {
    const filler = ['a','b','c','d'].map(item)
    const pending = [item('a')]
    let history = ['a','b','c','a']
    for (let i=0;i<2;i++) {
      const next = nextBrainstormStep(pending, history, filler)
      expect(next.reinforcement).toBe(true)
      expect(isSpaced(next.step.word.id, history)).toBe(true)
      history = [...history,next.step.word.id]
    }
    expect(nextBrainstormStep(pending, history, filler)).toEqual({step: pending[0],reinforcement:false})
    expect(nextBrainstormStep([], history, filler)).toBeNull()
  })
})
