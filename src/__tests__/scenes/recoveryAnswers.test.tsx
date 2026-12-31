import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest
} from '@jest/globals'
import {
  act,
  fireEvent,
  render,
  screen,
  within
} from '@testing-library/react-native'
import * as React from 'react'
import { TextInput } from 'react-native'
import { AirshipBridge } from 'react-native-airship'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { sprintf } from 'sprintf-js'

import { lstrings } from '../../common/locales/strings'
import { QuestionListModal } from '../../components/modals/QuestionListModal'
import { TextInputModal } from '../../components/modals/TextInputModal'
import {
  ChangeRecoveryParams,
  ChangeRecoveryScene
} from '../../components/scenes/existingAccout/ChangeRecoveryScene'
import { RecoveryLoginScene } from '../../components/scenes/RecoveryLoginScene'
import { Airship } from '../../components/services/AirshipInstance'
import { ReduxStore } from '../../components/services/ReduxStore'
import { questionsList } from '../../constants/recoveryQuestions'
import { Action } from '../../types/ReduxTypes'
import { getQuestionText } from '../../util/recoveryAnswers'
import { makeFakeImports } from '../util/fakeImports'
import { resetEventCount, typeText } from '../util/typeText'

// The modals can be swiped away, which needs the phone's own gestures:
jest.mock('react-native-gesture-handler', () => ({
  ...jest.requireActual<object>('react-native-gesture-handler'),
  GestureDetector: (props: { children: unknown }) => props.children
}))
const mockShare = jest.fn(async () => {})
jest.mock('react-native-share', () => ({
  __esModule: true,
  default: { open: async () => await mockShare() }
}))

const metrics = {
  frame: { height: 800, width: 400, x: 0, y: 0 },
  insets: { bottom: 0, left: 0, right: 0, top: 0 }
}
const SECOND_QUESTION = 'text:4:Made up two?'
const DATE_QUESTION = 'date::Made up day?'
const DATE_QUESTIONS = questionsList.filter(q => q.startsWith('date:'))
const TEXT_QUESTIONS = questionsList.filter(q => q.startsWith('text:4:'))

const changeRecovery = jest.fn(
  async (_questions: string[], _answers: string[]) => 'recovery-key'
)
const account = { changeRecovery, username: 'made-up' }
const loginWithRecovery2 = jest.fn(
  // The test ends at the request, so it needs no answer:
  async (_key: string, _username: string, _answers: string[]) =>
    await new Promise<never>(() => {})
)
const context = { loginWithRecovery2, watch: () => () => {} }
const imports = makeFakeImports(context)

const open = (action: Action, scene: React.ReactElement): void => {
  render(
    <ReduxStore imports={imports} initialAction={action}>
      <SafeAreaProvider initialMetrics={metrics}>
        <Airship>{scene}</Airship>
      </SafeAreaProvider>
    </ReduxStore>
  )
}
/** Opens setup for an account that has these questions, and unlocks them. */
const openSetup = async (userQuestions: string[]): Promise<void> => {
  openLockedSetup(userQuestions)
  await press(lstrings.recovery_change_button)
  await press(lstrings.ok)
}
const openLockedSetup = (userQuestions: string[]): void => {
  const params: ChangeRecoveryParams = {
    account: (account as unknown) as ChangeRecoveryParams['account'],
    questionsList,
    userQuestions
  }
  open(
    { type: 'NAVIGATE', data: { name: 'changeRecovery', params } },
    <ChangeRecoveryScene
      branding={{}}
      route={{ name: 'changeRecovery', params }}
    />
  )
}
const openLogin = (userQuestions: string[]): void => {
  const params = {
    recoveryKey: 'recovery-key',
    username: 'made-up',
    userQuestions
  }
  open(
    { type: 'NAVIGATE', data: { name: 'recoveryLogin', params } },
    <RecoveryLoginScene route={{ name: 'recoveryLogin', params }} />
  )
}

/** Presses a label, and waits for a modal to finish coming or going. */
const press = async (label: string, place = screen.root): Promise<void> => {
  await act(async () => {
    fireEvent.press(within(place).getByText(label))
    await jest.advanceTimersByTimeAsync(1000)
  })
}
/** Types into the answer box that is open, and submits it. */
const submit = async (text: string): Promise<void> => {
  resetEventCount()
  typeText(screen.UNSAFE_getByType(TextInput), text)
  await press(lstrings.submit, screen.UNSAFE_getByType(TextInputModal))
}
const openAnswer = async (number: number): Promise<void> =>
  await press(sprintf(lstrings.recovery_answer, number))
const enterText = async (number: number, text: string): Promise<void> => {
  await openAnswer(number)
  await submit(text)
}
/** Picks one of the questions on offer. */
const chooseQuestion = async (
  number: number,
  question: string
): Promise<void> => {
  await press(sprintf(lstrings.recovery_question, number))
  await press(
    getQuestionText(question),
    screen.UNSAFE_getByType(QuestionListModal)
  )
}
const hasCaseWarning = (): boolean =>
  screen.queryByText(lstrings.answer_case_sensitive) != null

const isBoxOpen = (): boolean =>
  screen.UNSAFE_queryByType(TextInputModal) != null

/** Neither save button may do anything yet. */
const cannotSave = async (): Promise<void> => {
  const modals = bridges.length
  await press(lstrings.confirm_email)
  await press(lstrings.confirm_share)
  expect(bridges.length).toBe(modals)
}
const save = async (): Promise<void> => {
  await press(lstrings.confirm_share)
  await press(lstrings.ok)
  // A save that failed would show an error instead:
  expect(screen.getByText(lstrings.recovery_success_title)).toBeTruthy()
  await press(lstrings.ok)
}

const { show } = Airship
const bridges: Array<AirshipBridge<any>> = []
beforeEach(() => {
  changeRecovery.mockClear()
  loginWithRecovery2.mockClear()
  jest.spyOn(Airship, 'show').mockImplementation(
    async renderModal =>
      await show<any>(bridge => {
        bridges.push(bridge)
        return renderModal(bridge)
      })
  )
})
afterEach(() => {
  // A modal that a test leaves open would come back in the next one:
  for (const bridge of bridges.splice(0)) bridge.remove()
})

describe('recovery setup', () => {
  it('shows questions in full, without their prefix', async () => {
    await openSetup(['Made up: which one?', SECOND_QUESTION])
    expect(screen.getByText('Made up: which one?')).toBeTruthy()
    expect(screen.getByText('Made up two?')).toBeTruthy()
  })

  describe.each([
    ['without a prefix', 'Made up one?'],
    ['with a colon', 'Made up: which one?'],
    ['that asks for two characters', 'text:2:Made up one?']
  ])('for a question %s', (_what, question) => {
    it.each([
      ['an empty', ''],
      ['a short', 'abc'],
      ['a blank', '    ']
    ])('keeps the box open for %s answer', async (_kind, text) => {
      await openSetup([question, SECOND_QUESTION])
      await enterText(1, text)
      expect(isBoxOpen()).toBe(true)
      expect(
        screen.getByText(sprintf(lstrings.min_length_error, 4))
      ).toBeTruthy()

      // Another try can still be right:
      await submit('abcd')
      expect(isBoxOpen()).toBe(false)
      expect(screen.getByText('abcd')).toBeTruthy()
    })

    it('saves the answers exactly as typed, once both are there', async () => {
      const answers = [' ab ', 'Two  Words ']
      await openSetup([question, SECOND_QUESTION])
      await cannotSave()
      await enterText(1, answers[0])
      await cannotSave()
      await enterText(2, answers[1])

      await save()
      expect(changeRecovery.mock.calls).toEqual([
        [[question, SECOND_QUESTION], answers]
      ])
    })
  })

  it('still asks for six characters where the question does', async () => {
    await openSetup(['text:6:Made up one?', SECOND_QUESTION])
    await enterText(1, 'abcde')
    expect(isBoxOpen()).toBe(true)
    expect(screen.getByText(sprintf(lstrings.min_length_error, 6))).toBeTruthy()
    await submit('abcdef')
    expect(isBoxOpen()).toBe(false)
  })

  it('saves the questions that a new user chooses', async () => {
    const [first, second] = TEXT_QUESTIONS
    openLockedSetup([])
    await cannotSave()
    await chooseQuestion(1, first)
    await cannotSave()
    await enterText(1, 'answer one')
    await cannotSave()
    await chooseQuestion(2, second)
    await cannotSave()
    await enterText(2, 'answer two')
    await save()
    expect(changeRecovery.mock.calls).toEqual([
      [
        [first, second],
        ['answer one', 'answer two']
      ]
    ])
  })

  it('offers and marks the chosen question, but not the other one', async () => {
    const [first, second, third] = TEXT_QUESTIONS.map(getQuestionText)
    await openSetup(TEXT_QUESTIONS.slice(0, 2))
    await press(sprintf(lstrings.recovery_question, 1))
    const { items, selected } = screen.UNSAFE_getByType(QuestionListModal).props
    expect(selected).toBe(first)
    expect(items).toEqual(expect.arrayContaining([first, third]))
    expect(items).not.toContain(second)
  })

  it('asks for a new answer when its question changes', async () => {
    const [first, second, third] = TEXT_QUESTIONS
    await openSetup([first, second])
    await enterText(1, 'answer one')
    await enterText(2, 'answer two')
    await chooseQuestion(1, third)
    expect(screen.queryByText('answer one')).toBeNull()
    expect(screen.getByText(lstrings.your_answer_label)).toBeTruthy()
    expect(screen.getByText('answer two')).toBeTruthy()
    await cannotSave()

    await enterText(1, 'answer three')
    await save()
    expect(changeRecovery.mock.calls).toEqual([
      [
        [third, second],
        ['answer three', 'answer two']
      ]
    ])
  })

  it('warns about case until both answers are dates', async () => {
    const [first, second] = DATE_QUESTIONS
    await openSetup(['Made up: which one?', SECOND_QUESTION])
    expect(hasCaseWarning()).toBe(true)
    await chooseQuestion(1, first)
    expect(hasCaseWarning()).toBe(true)
    await chooseQuestion(2, second)
    expect(hasCaseWarning()).toBe(false)
  })
})

describe('recovery login', () => {
  it('shows questions in full, without their prefix', () => {
    openLogin(['Made up: which one?', SECOND_QUESTION])
    expect(screen.getByText('Made up: which one?')).toBeTruthy()
    expect(screen.getByText('Made up two?')).toBeTruthy()
  })

  it.each([
    ['without a prefix', 'Made up one?'],
    ['with a colon', 'Made up: which one?']
  ])('takes a short answer to a question %s', async (_what, question) => {
    openLogin([question, SECOND_QUESTION])
    await enterText(1, 'a')
    expect(isBoxOpen()).toBe(false)
    await enterText(2, 'abcd')
    await press(lstrings.submit)
    expect(loginWithRecovery2.mock.calls).toEqual([
      ['recovery-key', 'made-up', ['a', 'abcd'], imports.accountOptions]
    ])
  })

  it('asks for as many characters as the question does', async () => {
    openLogin(['Made up one?', SECOND_QUESTION])
    await enterText(2, 'abc')
    expect(isBoxOpen()).toBe(true)
    expect(screen.getByText(sprintf(lstrings.min_length_error, 4))).toBeTruthy()
    await submit('abcd')
    expect(isBoxOpen()).toBe(false)
    expect(screen.getByText('abcd')).toBeTruthy()
  })

  it.each([
    ['without a prefix', 'Made up one?', true],
    ['with a colon', 'Made up: which one?', true],
    ['with a length', SECOND_QUESTION, true],
    ['for a date', DATE_QUESTION, false]
  ])('warns about case for a question %s: %s', (_what, question, warns) => {
    openLogin([question, DATE_QUESTION])
    expect(hasCaseWarning()).toBe(warns)
  })
})
