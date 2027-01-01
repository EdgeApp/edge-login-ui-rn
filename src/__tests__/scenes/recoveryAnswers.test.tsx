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
import { Platform, ScrollView, StyleSheet, TextInput } from 'react-native'
import { AirshipBridge, AirshipModal } from 'react-native-airship'
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { sprintf } from 'sprintf-js'

import { lstrings } from '../../common/locales/strings'
import { EdgeTouchableWithoutFeedback } from '../../components/common/EdgeTouchableWithoutFeedback'
import { FadeView } from '../../components/common/FadeView'
import { smallLayout } from '../../components/common/smallMotion'
import { SmoothScrollView } from '../../components/common/SmoothScrollView'
import { toRecoveryDateString } from '../../components/modals/DateModal'
import { QuestionListModal } from '../../components/modals/QuestionListModal'
import { TextInputModal } from '../../components/modals/TextInputModal'
import {
  ChangeRecoveryParams,
  ChangeRecoveryScene
} from '../../components/scenes/existingAccout/ChangeRecoveryScene'
import { RecoveryLoginScene } from '../../components/scenes/RecoveryLoginScene'
import { Airship } from '../../components/services/AirshipInstance'
import { ReduxStore } from '../../components/services/ReduxStore'
import { MainButton } from '../../components/themed/MainButton'
import { questionsList } from '../../constants/recoveryQuestions'
import { Action } from '../../types/ReduxTypes'
import { getQuestionText } from '../../util/recoveryAnswers'
import { makeFakeImports } from '../util/fakeImports'
import { Instance } from '../util/readTree'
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

/** The day the open date dialog shows. */
const shownDate = (): string =>
  toRecoveryDateString(screen.UNSAFE_getByType(DateTimePicker).props.value)
const isDialogOpen = (): boolean =>
  screen.UNSAFE_queryByType(DateTimePicker) != null
/** Sends what the picker does, and waits for a dialog to finish going. */
const pick = async (type: string, date?: Date): Promise<void> => {
  const picker = screen.UNSAFE_getByType(DateTimePicker)
  await act(async () => {
    // Android sends the date the picker opened with when it is dismissed:
    picker.props.onChange({ type }, date ?? picker.props.value)
    await jest.advanceTimersByTimeAsync(1000)
  })
}
const cancelDate = async (): Promise<void> => {
  if (Platform.OS === 'android') await pick('dismissed')
  else {
    await act(async () => {
      screen.UNSAFE_getByType(AirshipModal).props.onCancel()
      await jest.advanceTimersByTimeAsync(1000)
    })
  }
  expect(isDialogOpen()).toBe(false)
}
/** Confirms the dialog, after moving the picker when there is a date. */
const confirmDate = async (date?: Date): Promise<void> => {
  if (Platform.OS === 'android') await pick('set', date)
  else {
    if (date != null) await pick('set', date)
    await press(lstrings.done)
  }
  expect(isDialogOpen()).toBe(false)
}

const isBoxOpen = (): boolean =>
  screen.UNSAFE_queryByType(TextInputModal) != null

const isSentToEnd = (): boolean | undefined =>
  screen.UNSAFE_getByType(SmoothScrollView).props.scrollToEnd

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
      expect(isSentToEnd()).toBe(false)
      await enterText(2, answers[1])
      // The save buttons may be out of sight:
      expect(isSentToEnd()).toBe(true)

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

describe.each([
  ['setup', openLockedSetup],
  ['login', openLogin]
])('tall content in %s', (_name, openScene) => {
  it('can make it scroll', () => {
    openScene(['Made up one?', SECOND_QUESTION])
    const { contentContainerStyle } = screen.UNSAFE_getByType(ScrollView).props
    const style = StyleSheet.flatten(contentContainerStyle)
    // It fills the screen, and may outgrow it:
    expect(style.flexGrow).toBe(1)
    expect(style.flex).toBeUndefined()
    // A margin would come on top of the height of the screen:
    const { contentStyle } = screen.UNSAFE_getByType(SmoothScrollView).props
    expect(StyleSheet.flatten(contentStyle).marginTop).toBeUndefined()
  })
})

describe('the motion of the recovery scenes', () => {
  /** The `layout` of the closest animated view around an element. */
  const layoutAround = (instance: Instance): unknown => {
    let node = instance.parent!
    while (node.type !== Animated.View) node = node.parent!
    return node.props.layout
  }
  // Reanimated plays no entering animation while this mounts, and no exiting
  // one when it is removed. It has to hold everything that fades:
  const configOfScene = (): typeof screen.root => {
    let config = screen.UNSAFE_getByType(ScrollView).parent!
    while (config.type !== LayoutAnimationConfig) {
      // No view of its own may come between them:
      expect(typeof config.type).not.toBe('string')
      config = config.parent!
    }
    expect(config.props).toMatchObject({
      skipEntering: true,
      skipExiting: true
    })
    return config
  }
  const exits = (): number =>
    screen
      .UNSAFE_getAllByType(Animated.View)
      .filter(view => view.props.exiting != null).length
  /** The closest view around a text that fades in and out. */
  const fadeAround = (text: string): Instance => {
    let node = screen.getByText(text)
    while (node.type !== Animated.View || node.props.exiting == null) {
      node = node.parent!
    }
    return node
  }
  /** What React keeps for that view, for as long as it is the same one. */
  const mountedFadeAround = (text: string): unknown => {
    const [animated] = fadeAround(text).children
    if (typeof animated === 'string') throw new Error('Expected a view')
    expect(animated.instance).toBeInstanceOf(React.Component)
    return animated.instance
  }

  it.each([
    ['setup', openSetup],
    ['login', openLogin]
  ])('moves all that is below a tile in %s', async (_name, openScene) => {
    await openScene(['Made up one?', SECOND_QUESTION])
    // The part of a tile that is around the tile's own motion:
    const tiles = screen.UNSAFE_getAllByType(EdgeTouchableWithoutFeedback)
    expect(tiles).toHaveLength(4)
    for (const tile of tiles) expect(layoutAround(tile)).toBe(smallLayout)
  })

  // An iPhone's insets arrive just after the scene opens, and move Submit:
  it('moves the rest of login, but Submit only once it can', async () => {
    openLogin(['Made up one?', SECOND_QUESTION])
    const warning = screen.getByText(lstrings.answer_case_sensitive)
    const submitLayout = (): unknown =>
      layoutAround(screen.UNSAFE_getAllByType(MainButton)[0])
    expect(layoutAround(warning)).toBe(smallLayout)
    expect(submitLayout()).toBeUndefined()

    // Before the first answer, which can already move it:
    await openAnswer(1)
    expect(isBoxOpen()).toBe(true)
    expect(submitLayout()).toBe(smallLayout)
    await submit('abcd')
    expect(submitLayout()).toBe(smallLayout)
  })

  it.each([
    ['setup', openLockedSetup],
    ['login', openLogin]
  ])('opens and leaves %s at once', (_name, openScene) => {
    openScene(['Made up one?', SECOND_QUESTION])
    const removed = jest.spyOn(
      LayoutAnimationConfig.prototype,
      'componentWillUnmount'
    )
    const config = configOfScene()
    expect(
      config
        .findAllByType(Animated.View)
        .filter(view => view.props.exiting != null)
    ).toHaveLength(exits())
    for (const fade of screen.UNSAFE_getAllByType(FadeView)) {
      expect(fade.props.noFadeIn === true || fade.props.visible === false).toBe(
        true
      )
    }

    const { instance } = config
    screen.unmount()
    expect(removed.mock.contexts).toContain(instance)
    removed.mockRestore()
  })

  it('fades the buttons and the warning once Change is confirmed', async () => {
    openLockedSetup(['Made up one?', SECOND_QUESTION])
    const { instance } = configOfScene()
    expect(screen.queryByText(lstrings.answer_case_sensitive)).toBeNull()
    const oldButtons = mountedFadeAround(lstrings.recovery_change_button)
    await press(lstrings.recovery_change_button)
    await press(lstrings.ok)

    expect(screen.queryByText(lstrings.recovery_change_button)).toBeNull()
    // One view for both would swap the buttons inside it at once:
    const newButtons = mountedFadeAround(lstrings.confirm_share)
    expect(newButtons === oldButtons).toBe(false)
    for (const text of [
      lstrings.confirm_share,
      lstrings.answer_case_sensitive
    ]) {
      const node = fadeAround(text)
      expect(node.props.entering).toBeDefined()
      expect(node.props.layout).toBeUndefined()
      // The view around it takes it to its new place:
      expect(layoutAround(node)).toBe(smallLayout)
    }
    // The scene itself stayed, so what left could fade:
    expect(configOfScene().instance).toBe(instance)
  })
})

describe.each(['ios', 'android'] as const)('a date answer on %s', system => {
  const { OS } = Platform
  beforeEach(() => {
    Platform.OS = system
  })
  afterEach(() => {
    Platform.OS = OS
  })

  const cannotSubmit = async (): Promise<void> => {
    await press(lstrings.submit)
    expect(loginWithRecovery2).not.toHaveBeenCalled()
  }
  const submitLogin = async (): Promise<string[]> => {
    await press(lstrings.submit)
    return loginWithRecovery2.mock.calls[0][2]
  }
  const saveSetup = async (): Promise<string[]> => {
    await save()
    return changeRecovery.mock.calls[0][1]
  }

  describe.each([
    ['in setup', openSetup, cannotSave, saveSetup],
    ['at login', openLogin, cannotSubmit, submitLogin]
  ])('%s', (_where, openScene, cannotSend, send) => {
    beforeEach(async () => {
      await openScene([DATE_QUESTION, SECOND_QUESTION])
      await enterText(2, 'abcd')
    })

    it('stays empty when its dialog is closed', async () => {
      await openAnswer(1)
      expect(shownDate()).toBe(toRecoveryDateString(new Date()))
      await cancelDate()
      expect(screen.getByText(lstrings.your_answer_label)).toBeTruthy()
      await cannotSend()
    })

    // Android's picker sends nothing until it closes:
    if (system === 'ios') {
      it('keeps the turned date after an event without one', async () => {
        await openAnswer(1)
        await pick('set', new Date(1990, 6, 4))
        await act(async () => {
          screen
            .UNSAFE_getByType(DateTimePicker)
            .props.onChange({ type: 'set' }, undefined)
        })
        await press(lstrings.done)
        expect(await send()).toEqual(['1990-7-4', 'abcd'])
      })

      it('stays empty when its dialog is closed after a turn', async () => {
        await openAnswer(1)
        await pick('set', new Date(1990, 6, 4))
        await cancelDate()
        expect(screen.getByText(lstrings.your_answer_label)).toBeTruthy()
        await cannotSend()
      })
    }

    it('keeps its date when its dialog is closed, and opens at it', async () => {
      await openAnswer(1)
      await confirmDate(new Date(1990, 6, 4))
      expect(screen.getByText('1990-7-4')).toBeTruthy()

      await openAnswer(1)
      expect(shownDate()).toBe('1990-7-4')
      await cancelDate()
      expect(screen.getByText('1990-7-4')).toBeTruthy()
      expect(await send()).toEqual(['1990-7-4', 'abcd'])
    })

    it('keeps its date when the same one is confirmed', async () => {
      await openAnswer(1)
      await confirmDate(new Date(1990, 6, 4))
      await openAnswer(1)
      await confirmDate()
      expect(await send()).toEqual(['1990-7-4', 'abcd'])
    })

    it('is today when that is confirmed', async () => {
      const today = toRecoveryDateString(new Date())
      await openAnswer(1)
      await confirmDate()
      expect(await send()).toEqual([today, 'abcd'])
    })
  })
})
