import { describe, it, expect } from 'vitest'
import { nextRevisionTopic, revisionTopics, revisionDay, revisionVocabulary, topicWords, revisionWordPriority } from '../../../apps/web/lib/content/topic-revision.ts'
import vocabulary from '../../../content/pl-b1-ru/vocabulary.json'
import exercisePack from '../../../content/pl-b1-ru/topic-revision-exercises.json'
import curriculum from '../../../content/pl-b1-ru/curriculum.json'
import rules from '../../../content/pl-b1-ru/grammar-rules.json'
import morphology from '../../../content/pl-b1-ru/morphology.json'
import reading from '../../../content/pl-b1-ru/reading/day-1001.json'
import { revisionExercisesFor, restoreRevisionExercise } from '../../../apps/web/lib/engine/revision-exercises.ts'

describe('optional topic revision', () => {
  const topic = revisionTopics[0]
  const completed = [{kind: 'day', dayNumber: 1, completedAt: new Date()}, {kind: 'topic-revision', dayNumber: topic.dayNumber, completedAt: new Date()}]
  it('does not replace existing lessons or advance B1 days', () => {
    const original = JSON.stringify(curriculum)
    expect(nextRevisionTopic({topicRevision:false}, completed)).toBeUndefined()
    expect(nextRevisionTopic({topicRevision:true}, completed)).toBeUndefined()
    expect(nextRevisionTopic({topicRevision:true}, completed.slice(0,1))).toEqual(topic)
    const day = revisionDay(curriculum.days[1], topic)
    expect(day.day).toBe(1001)
    expect(day.grammarRuleIds).toEqual(topic.ruleIds)
    expect(JSON.stringify(curriculum)).toBe(original)
    expect(curriculum.days.some(d => d.day === day.day)).toBe(false)
  })
  it('keeps canonical word IDs and validates every topic reference', () => {
    const merged = new Map([...revisionVocabulary, ...vocabulary.items].map(w=>[w.id,w]))
    expect(topicWords(topic,merged)).toEqual(topic.lexemeIds)
    expect(revisionWordPriority({topicRevision:true},completed,merged)).toEqual(topic.lexemeIds)
    expect(revisionWordPriority({topicRevision:false},completed,merged)).toEqual([])
    expect(merged.get('pl.klucz')).toEqual(vocabulary.items.find(w=>w.id==='pl.klucz'))
    expect(new Set(revisionVocabulary.map(w=>w.id)).size).toBe(revisionVocabulary.length)
    expect(revisionVocabulary.every(w=>!vocabulary.items.some(existing=>existing.id===w.id))).toBe(true)
    const ruleIds=new Set(rules.rules.map(r=>r.id))
    expect(topic.ruleIds.every(id=>ruleIds.has(id))).toBe(true)
  })
  it('has unique, unambiguous exercises and independent reading IDs', () => {
    const set = exercisePack.topics[topic.dayNumber]
    expect(set.gaps.length).toBeGreaterThanOrEqual(10)
    expect(new Set(set.gaps.map(g=>g.pl)).size).toBe(set.gaps.length)
    for (const gap of set.gaps) {
      expect(gap.pl.split('___')).toHaveLength(2)
      expect(new Set(gap.distractors).size).toBe(3)
      expect(gap.distractors).not.toContain(gap.answers[0])
      if (morphology.paradigms[gap.lemma]) expect(Object.values(morphology.paradigms[gap.lemma]).flat()).toContain(gap.answers[0])
    }
    const exercises = revisionExercisesFor(topic.dayNumber, {grammarExercisesPerDay:20,grammarLessonFormats:['choice','typed','write']})
    expect(exercises).toHaveLength(20)
    expect(new Set(exercises.map(e=>e.id)).size).toBe(20)
    for (const e of exercises) expect(restoreRevisionExercise(e.id)).toEqual(e)
    expect(reading.day).toBe(topic.dayNumber)
    expect(curriculum.days.every(d=>d.day!==reading.day)).toBe(true)
    for (const q of reading.questions) {
      expect(reading.text).toContain(q.evidence)
      expect(q.options.filter(value=>value===q.answer)).toHaveLength(1)
    }
  })
})
