import { describe, expect, it } from '@jest/globals'

import { toRecoveryDateString } from '../../components/modals/DateModal'
import { questionsList } from '../../constants/recoveryQuestions'
import {
  getQuestionMinLength,
  getQuestionText,
  getSetupMinLength,
  isSetupAnswerAllowed,
  parseRecoveryDate
} from '../../util/recoveryAnswers'

describe('the words of a question', () => {
  it.each([
    ['date::Made up?', 'Made up?'],
    ['text::Made up?', 'Made up?'],
    ['text:4:Made up?', 'Made up?'],
    ['text:12:Made up?', 'Made up?'],
    ['text:Made up?', 'Made up?'],
    ['text:4:Made up: which one?', 'Made up: which one?'],
    ['Made up?', 'Made up?'],
    ['Made up: which one?', 'Made up: which one?'],
    ['Made up: one: or two?', 'Made up: one: or two?'],
    ['Made up:9:which?', 'Made up:9:which?'],
    ['My text:9:which?', 'My text:9:which?'],
    ['', '']
  ])('of "%s" are "%s"', (question, text) => {
    expect(getQuestionText(question)).toBe(text)
  })

  it('differ between all the questions on offer', () => {
    const texts = questionsList.map(getQuestionText)
    expect(new Set(texts).size).toBe(questionsList.length)
    questionsList.forEach((question, i) =>
      expect(question.endsWith(`:${texts[i]}`)).toBe(true)
    )
  })
})

describe('the shortest answer to a question', () => {
  it.each([
    ['text:2:Made up?', 2, 4],
    ['text:4:Made up?', 4, 4],
    ['text:6:Made up?', 6, 6],
    ['text::Made up?', 0, 4],
    ['date::Made up?', 0, 4],
    ['Made up?', 0, 4],
    ['Made up: which one?', 0, 4],
    ['Made up: one: or two?', 0, 4],
    ['Made up: 9 or 10?', 0, 4],
    ['Made up:9:which?', 0, 4],
    ['My text:9:which?', 0, 4]
  ])('of "%s" is %d, and %d in setup', (question, own, setup) => {
    expect(getQuestionMinLength(question)).toBe(own)
    expect(getSetupMinLength(question)).toBe(setup)
  })
})

describe('an answer in setup', () => {
  it.each([
    ['nothing', '', false],
    ['three characters', 'abc', false],
    ['four characters', 'abcd', true],
    ['four spaces', '    ', false],
    ['a tab and spaces', '\t   ', false],
    ['spaces around letters', ' ab ', true],
    ['two emoji', '\u{1F600}\u{1F600}', true]
  ])('may be %s: "%s" gives %s', (_what, answer, allowed) => {
    for (const question of ['Made up?', 'Made: up?', 'text:2:Made up?']) {
      expect(isSetupAnswerAllowed(question, answer)).toBe(allowed)
    }
  })

  it('has the six characters that a question asks for', () => {
    expect(isSetupAnswerAllowed('text:6:Made up?', 'abcde')).toBe(false)
    expect(isSetupAnswerAllowed('text:6:Made up?', 'abcdef')).toBe(true)
  })

  it('may be any date', () => {
    expect(isSetupAnswerAllowed('date::Made up?', '1990-7-4')).toBe(true)
    expect(isSetupAnswerAllowed('date::Made up?', '')).toBe(false)
  })
})

describe('a date answer', () => {
  it.each(['1990-1-1', '1990-7-4', '1990-12-31', '2000-2-29', '99-1-1'])(
    'gives the same text back: %s',
    answer => {
      const date = parseRecoveryDate(answer)
      expect(date).toBeDefined()
      expect(toRecoveryDateString(date as Date)).toBe(answer)
      expect(date?.getHours()).toBe(12)
    }
  )

  it.each([
    '',
    'July 4',
    '1990-07-04',
    '1990-7',
    '1990-7-4 ',
    '1990-0-1',
    '1990-13-1',
    '2001-2-29'
  ])('is not "%s"', answer => {
    expect(parseRecoveryDate(answer)).toBeUndefined()
  })
})
