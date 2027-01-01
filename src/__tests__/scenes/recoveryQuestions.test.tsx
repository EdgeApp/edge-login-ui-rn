import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest
} from '@jest/globals'
import DateTimePicker from '@react-native-community/datetimepicker'
import {
  act,
  fireEvent,
  render,
  screen,
  within
} from '@testing-library/react-native'
import * as React from 'react'
import { Platform, ScrollView, TextInput } from 'react-native'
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
import { Action, Imports } from '../../types/ReduxTypes'
import { resetEventCount, typeText } from '../util/typeText'

jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: 'DateTimePicker'
}))
// The scenes import the modal for the phone's system. This picks it as they
// use it instead, so one run covers both:
jest.mock('../../components/modals/DateModal', () => {
  const modals = jest.requireActual<
    typeof import('../../components/modals/DateModal')
  >('../../components/modals/DateModal')
  const { Platform } = jest.requireActual<typeof import('react-native')>(
    'react-native'
  )
  return {
    toRecoveryDateString: modals.toRecoveryDateString,
    get DateModal() {
      return Platform.OS === 'android'
        ? modals.DateModalAndroid
        : modals.DateModal
    }
  }
})
interface Email {
  to: string
  body: string
}
const mockEmail = jest.fn(async (email: Email) => {})
jest.mock('react-native-email-link', () => ({
  openComposer: async (email: Email) => await mockEmail(email)
}))
// The modals can be swiped away, which needs the phone's own gestures:
jest.mock('react-native-gesture-handler', () => ({
  ...jest.requireActual<object>('react-native-gesture-handler'),
  GestureDetector: (props: { children: unknown }) => props.children
}))
interface Shared {
  message: string
}
const mockShare = jest.fn(async (shared: Shared) => {})
jest.mock('react-native-share', () => ({
  __esModule: true,
  default: { open: async (shared: Shared) => await mockShare(shared) }
}))

/**
 * TestRail C780690, C780693, C780713, C780694 and C780712: what someone may
 * choose and answer when they set up password recovery, and that the same
 * answers come out when they use it to log in.
 */

const {
  change_recovery_question1: ANNIVERSARY,
  change_recovery_question2: BIRTHDATE,
  change_recovery_question4: FOUR_LETTERS,
  change_recovery_question8: ADDRESS,
  change_recovery_question13: SIX_LETTERS
} = lstrings
const metrics = {
  frame: { height: 800, width: 400, x: 0, y: 0 },
  insets: { bottom: 0, left: 0, right: 0, top: 0 }
}
const HOUR = 60 * 60 * 1000

const changeRecovery = jest.fn(
  async (questions: string[], answers: string[]) => 'recovery-key'
)
const account = { changeRecovery, username: 'made-up' }
const loginWithRecovery2 = jest.fn(
  // The test ends at the request, so it needs no answer:
  async (key: string, username: string, answers: string[]) =>
    await new Promise<never>(() => {})
)
const context = { loginWithRecovery2, watch: () => () => {} }
const imports: Imports = {
  accountOptions: {},
  context: (context as unknown) as Imports['context'],
  experimentConfig: ({} as unknown) as Imports['experimentConfig'],
  onPerfEvent: () => {}
}

/** What setup gave the core. The login gets only the questions back. */
const saved = (): { questions: string[]; answers: string[] } => {
  expect(changeRecovery).toHaveBeenCalledTimes(1)
  const [questions, answers] = changeRecovery.mock.calls[0]
  return { questions, answers }
}

const open = (action: Action, scene: React.ReactElement): void => {
  render(
    <ReduxStore imports={imports} initialAction={action}>
      <SafeAreaProvider initialMetrics={metrics}>
        <Airship>{scene}</Airship>
      </SafeAreaProvider>
    </ReduxStore>
  )
}
/** Someone who already has recovery comes with the questions they saved. */
const openSetup = (userQuestions: string[] = []): void => {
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
const question = (number: number): string =>
  sprintf(lstrings.recovery_question, number)
const answer = (number: number): string =>
  sprintf(lstrings.recovery_answer, number)

const choose = async (number: number, text: string): Promise<void> => {
  await press(question(number))
  // The list draws its last rows once someone scrolls to them:
  const [list] = screen.UNSAFE_getAllByType(ScrollView).slice(-1)
  const listHeight = questionsList.length * 100
  await act(async () => {
    fireEvent(list, 'contentSizeChange', 400, listHeight)
    fireEvent(list, 'layout', {
      nativeEvent: { layout: { height: 800, width: 400, x: 0, y: 0 } }
    })
    fireEvent.scroll(list, {
      nativeEvent: {
        contentOffset: { x: 0, y: listHeight - 800 },
        contentSize: { height: listHeight, width: 400 },
        layoutMeasurement: { height: 800, width: 400 }
      }
    })
    await jest.advanceTimersByTimeAsync(1000)
  })
  await press(text)
}
/** Leaves the text box open when it refuses the text. */
const enterText = async (number: number, text: string): Promise<void> => {
  await press(answer(number))
  await retype(text)
}
const retype = async (
  text: string,
  button: string = lstrings.submit
): Promise<void> => {
  resetEventCount()
  typeText(screen.UNSAFE_getByType(TextInput), text)
  await press(button, screen.UNSAFE_getByType(TextInputModal))
}
/** Picks a date. Only iOS then needs "Done": Android's dialog closes itself. */
const enterDate = async (number: number, date: Date): Promise<void> => {
  await press(answer(number))
  const picker = screen.UNSAFE_getByType(DateTimePicker)
  await act(async () => {
    picker.props.onChange({ type: 'set' }, date)
    await jest.advanceTimersByTimeAsync(1000)
  })
  if (Platform.OS === 'ios') await press(lstrings.done)
}
/** Saves the answers, and sends the recovery link by the chosen button. */
const save = async (way: 'email' | 'share' = 'share'): Promise<void> => {
  if (way === 'email') {
    await press(lstrings.confirm_email)
    await retype('someone@example.com', lstrings.next_label)
  } else {
    await press(lstrings.confirm_share)
    await press(lstrings.ok)
  }
  expect(mockEmail.mock.calls.map(([email]) => email.to)).toEqual(
    way === 'email' ? ['someone@example.com'] : []
  )
  expect(mockShare).toHaveBeenCalledTimes(way === 'share' ? 1 : 0)
  // Without the key that the core gave, nobody can use the recovery:
  const message =
    way === 'email'
      ? mockEmail.mock.calls[0][0].body
      : mockShare.mock.calls[0][0].message
  expect(message).toContain('edge://recovery?token=recovery-key')
  expect(message).toContain('https://deep.edge.app/recovery#recovery-key')
  expect(message).toContain(`${lstrings.recovery_token}: recovery-key`)
  // A save or a send that failed would show an error instead:
  expect(screen.getByText(lstrings.recovery_success_title)).toBeTruthy()
  await press(lstrings.ok)
}
/** Neither save button may do anything yet. */
const cannotSave = async (): Promise<void> => {
  const modals = bridges.length
  await press(lstrings.confirm_email)
  await press(lstrings.confirm_share)
  expect(bridges.length).toBe(modals)
}

const { show } = Airship
const bridges: Array<Pick<AirshipBridge<unknown>, 'remove'>> = []
beforeEach(() => {
  jest.spyOn(Airship, 'show').mockImplementation(
    async renderModal =>
      await show<unknown>(bridge => {
        bridges.push(bridge)
        return renderModal(bridge)
      })
  )
})
afterEach(() => {
  // A modal that a test leaves open would come back in the next one:
  for (const bridge of bridges.splice(0)) bridge.remove()
})

beforeEach(() => {
  changeRecovery.mockClear()
  loginWithRecovery2.mockClear()
  mockEmail.mockClear()
  mockShare.mockClear()
})

describe('recovery setup', () => {
  it.each<[number, number, 'email' | 'share']>([
    [1, 2, 'share'],
    [2, 1, 'email']
  ])(
    'C780690: needs both questions and both answers, with number %d before number %d, saved by %s',
    async (first, second, way) => {
      openSetup()
      await cannotSave()
      await choose(first, FOUR_LETTERS)
      await cannotSave()
      await enterText(first, 'Levis')
      await cannotSave()
      await choose(second, ADDRESS)
      await cannotSave()

      await enterText(second, '12 Oak St')
      await save(way)
      const pairs = [
        [`text:4:${FOUR_LETTERS}`, 'Levis'],
        [`text:4:${ADDRESS}`, '12 Oak St']
      ]
      if (first === 2) pairs.reverse()
      expect(saved()).toEqual({
        questions: pairs.map(([question]) => question),
        answers: pairs.map(([, answer]) => answer)
      })
    }
  )

  it.each([
    [1, 2],
    [2, 1]
  ])(
    'C780690: needs both answers again to change saved questions, with number %d before number %d',
    async (first, second) => {
      const questions = [`text:4:${FOUR_LETTERS}`, `text:4:${ADDRESS}`]
      openSetup(questions)
      await press(lstrings.recovery_change_button)
      await press(lstrings.ok)
      await cannotSave()
      await enterText(first, 'Levis')
      await cannotSave()

      await enterText(second, '12 Oak St')
      await save()
      const answers = ['Levis', '12 Oak St']
      if (first === 2) answers.reverse()
      expect(saved()).toEqual({ questions, answers })
    }
  )

  it('C780690: needs a new answer once the question changes', async () => {
    openSetup()
    await choose(1, FOUR_LETTERS)
    await enterText(1, 'Levis')
    await choose(2, SIX_LETTERS)
    await enterText(2, 'Jordan')
    await choose(1, ADDRESS)
    await cannotSave()

    await enterText(1, '12 Oak St')
    await save()
    expect(saved()).toEqual({
      questions: [`text:4:${ADDRESS}`, `text:6:${SIX_LETTERS}`],
      answers: ['12 Oak St', 'Jordan']
    })
  })

  // An account from before questions had a prefix can save empty answers:
  // https://github.com/EdgeApp/edge-login-ui-rn/issues/320
  it.failing('C780690: needs answers to old questions too', async () => {
    openSetup(['Legacy one?', 'Legacy two?'])
    await press(lstrings.recovery_change_button)
    await press(lstrings.ok)
    await enterText(1, '')
    expect(screen.getByText(sprintf(lstrings.min_length_error, 4))).toBeTruthy()
  })

  it('C780693: does not offer the same question twice', async () => {
    const offered = (): string[] =>
      screen.UNSAFE_getByType(QuestionListModal).props.items
    const all = questionsList.map(text => text.split(':')[2])

    openSetup()
    await press(question(1))
    expect(offered()).toEqual(all)
    await press(FOUR_LETTERS)

    await press(question(2))
    expect(offered()).toEqual(all.filter(text => text !== FOUR_LETTERS))
    await press(ADDRESS)

    // The first one can still keep its own question:
    await press(question(1))
    expect(offered()).toEqual(all.filter(text => text !== ADDRESS))
  })

  it.each([
    [FOUR_LETTERS, 4, 'abc', 'abcd'],
    [SIX_LETTERS, 6, 'abcde', 'abcdef']
  ])(
    'C780713: refuses an answer to "%s" under %d characters',
    async (text, minimum, short, long) => {
      openSetup()
      await choose(1, text)
      await enterText(1, short)
      expect(
        screen.getByText(sprintf(lstrings.min_length_error, minimum))
      ).toBeTruthy()
      expect(screen.queryByText(short)).toBeNull()

      // The box stays open for another try:
      await retype(long)
      expect(screen.UNSAFE_queryByType(TextInput)).toBeNull()
      expect(screen.getByText(long)).toBeTruthy()
    }
  )

  it('asks for four characters or more in every text answer', () => {
    const minimums = questionsList
      .map(text => text.split(':'))
      .filter(([type]) => type === 'text')
      .map(([, minimum]) => Number(minimum))
    expect(Math.min(...minimums)).toBe(4)
  })
})

describe('recovery setup and login', () => {
  it('C780694: takes symbols and emoji, and sends them back unchanged', async () => {
    // The core sends only a hash of each answer, so any change between setup
    // and login locks the user out. Hence the outer spaces, the joined emoji,
    // and one accent as a single character and one as two:
    const answers = [
      ' #5 "Éla\u0301n" & <b>\\\\%s ',
      '\u{1F600}\u{1F468}\u200D\u{1F469}\u200D\u{1F467}'
    ]
    openSetup()
    await choose(1, FOUR_LETTERS)
    await enterText(1, answers[0])
    await choose(2, ADDRESS)
    await enterText(2, answers[1])
    await save()
    expect(saved().answers).toEqual(answers)
    screen.unmount()

    openLogin(saved().questions)
    await enterText(1, answers[0])
    await enterText(2, answers[1])
    await press(lstrings.submit)
    expect(loginWithRecovery2).toHaveBeenCalledTimes(1)
    expect(loginWithRecovery2.mock.calls[0]).toEqual([
      'recovery-key',
      'made-up',
      answers,
      imports.accountOptions
    ])
  })

  it('C780713: refuses answers that are too short at login too', async () => {
    openLogin([`text:4:${FOUR_LETTERS}`, `text:6:${SIX_LETTERS}`])
    await enterText(1, 'abc')
    expect(screen.getByText(sprintf(lstrings.min_length_error, 4))).toBeTruthy()
    await retype('abcd')
    await enterText(2, 'abcde')
    expect(screen.getByText(sprintf(lstrings.min_length_error, 6))).toBeTruthy()
    await retype('abcdef')

    await press(lstrings.submit)
    expect(loginWithRecovery2).toHaveBeenCalledTimes(1)
    expect(loginWithRecovery2.mock.calls[0][2]).toEqual(['abcd', 'abcdef'])
  })

  describe('with dates', () => {
    const { OS } = Platform
    afterEach(() => {
      Platform.OS = OS
      jest.restoreAllMocks()
    })

    /**
     * Puts the phone in a time zone. The test process has only one, so this
     * replaces the three getters that `toRecoveryDateString` reads. The other
     * ones still follow this computer's zone.
     */
    const travel = (hoursEast: number): void => {
      const local = (date: Date): Date =>
        new Date(date.valueOf() + hoursEast * HOUR)
      jest
        .spyOn(Date.prototype, 'getFullYear')
        .mockImplementation(function (this: Date) {
          return local(this).getUTCFullYear()
        })
      jest
        .spyOn(Date.prototype, 'getMonth')
        .mockImplementation(function (this: Date) {
          return local(this).getUTCMonth()
        })
      jest
        .spyOn(Date.prototype, 'getDate')
        .mockImplementation(function (this: Date) {
          return local(this).getUTCDate()
        })
    }
    /** What the picker gives for a day, at a time of that day where the phone is. */
    const pick = (day: string, time: string, hoursEast: number): Date =>
      new Date(Date.parse(`${day}T${time}:00Z`) - hoursEast * HOUR)

    it('opens the picker of the phone the app loads on', () => {
      jest.isolateModules(() => {
        const native = jest.requireActual<typeof import('react-native')>(
          'react-native'
        )
        native.Platform.OS = 'android'
        const modals = jest.requireActual<
          typeof import('../../components/modals/DateModal')
        >('../../components/modals/DateModal')
        expect(modals.DateModal).toBe(modals.DateModalAndroid)
      })
    })

    // Android's dialog gives the date it opened with, which counts as chosen:
    // https://github.com/EdgeApp/edge-login-ui-rn/issues/321
    it.failing(
      "C780690: keeps the date when Android's dialog is cancelled",
      async () => {
        Platform.OS = 'android'
        openSetup()
        await choose(1, ANNIVERSARY)
        await enterDate(1, new Date(1990, 6, 4))
        await press(answer(1))
        const { onChange, value } = screen.UNSAFE_getByType(
          DateTimePicker
        ).props
        await act(async () => onChange({ type: 'dismissed' }, value))
        expect(screen.getByText('1990-7-4')).toBeTruthy()
      }
    )

    it.each<['ios' | 'android', number, number]>([
      ['ios', -10, -10],
      ['android', -10, -10],
      ['ios', 14, 14],
      ['android', 14, 14],
      ['ios', 14, -10],
      ['android', -10, 14]
    ])(
      'C780712: gives the same days back on %s, set up at UTC %d and used at UTC %d',
      async (os, setupZone, loginZone) => {
        Platform.OS = os
        travel(setupZone)
        openSetup()
        await choose(1, ANNIVERSARY)
        await enterDate(1, pick('1990-07-04', '00:30', setupZone))
        await choose(2, BIRTHDATE)
        await enterDate(2, pick('2000-12-31', '23:30', setupZone))
        await save()

        // Accounts already hold answers in this form:
        expect(saved()).toEqual({
          questions: [`date::${ANNIVERSARY}`, `date::${BIRTHDATE}`],
          answers: ['1990-7-4', '2000-12-31']
        })
        screen.unmount()

        travel(loginZone)
        openLogin(saved().questions)
        await enterDate(1, pick('1990-07-04', '23:30', loginZone))
        await enterDate(2, pick('2000-12-31', '00:30', loginZone))
        await press(lstrings.submit)
        expect(loginWithRecovery2).toHaveBeenCalledTimes(1)
        expect(loginWithRecovery2.mock.calls[0][2]).toEqual(saved().answers)
      }
    )
  })
})
