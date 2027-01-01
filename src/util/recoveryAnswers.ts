/** The fewest characters that setup takes for a typed answer. */
export const MIN_SETUP_ANSWER_LENGTH = 4

/**
 * Whether the answer is a date from the dialog. Every other answer is typed,
 * and is case-sensitive, also where an older question has no prefix.
 */
export function isDateQuestion(question: string): boolean {
  return question.startsWith('date:')
}

/**
 * The words of a question, without the `date::` or `text:4:` in front. They are
 * never saved, but setup finds the chosen question by them, so they have to
 * stay the exact end of the question. Questions from older versions have no
 * such prefix, and keep any colon of their own.
 */
export function getQuestionText(question: string): string {
  return question.replace(/^(?:date|text):(?:\d*:)?/, '')
}

/**
 * The number of characters a question itself asks for, as in `text:4:…`.
 * Questions from older versions have no such prefix, and can hold a colon of
 * their own, so they ask for none. Login goes by this alone, since existing
 * accounts may have shorter answers than setup takes now.
 */
export function getQuestionMinLength(question: string): number {
  const match = /^text:(\d+):/.exec(question)
  return match == null ? 0 : parseInt(match[1])
}

/** The number of characters setup asks for in a typed answer. */
export function getSetupMinLength(question: string): number {
  return Math.max(getQuestionMinLength(question), MIN_SETUP_ANSWER_LENGTH)
}

/**
 * The day that a date answer like `1990-7-4` names, or `undefined` for any
 * other text. This is the inverse of `toRecoveryDateString`. The time is noon,
 * which exists on every day, even where the clocks change at midnight.
 */
export function parseRecoveryDate(answer: string): Date | undefined {
  const match = /^([1-9]\d*)-([1-9]\d?)-([1-9]\d?)$/.exec(answer)
  if (match == null) return
  const [year, month, day] = match.slice(1).map(Number)

  // The constructor would take the years 0 to 99 for 1900 to 1999:
  const date = new Date(2000, 0, 1, 12)
  date.setFullYear(year, month - 1, day)
  // Days that do not exist, like 2001-2-29, roll over into another month:
  if (date.getMonth() !== month - 1 || date.getDate() !== day) return
  return date
}

/**
 * Whether someone may set up recovery with an answer. This never changes the
 * answer, since a login has to give the very same text.
 */
export function isSetupAnswerAllowed(
  question: string,
  answer: string
): boolean {
  if (isDateQuestion(question)) return answer !== ''
  if (answer.trim() === '') return false
  return answer.length >= getSetupMinLength(question)
}
