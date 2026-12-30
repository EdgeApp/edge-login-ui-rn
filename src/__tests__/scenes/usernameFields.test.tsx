import { afterAll, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { ChallengeError } from 'edge-core-js'
import * as React from 'react'
import { ActivityIndicator } from 'react-native'

import { lstrings } from '../../common/locales/strings'
import { NewAccountUsernameScene } from '../../components/scenes/newAccount/NewAccountUsernameScene'
import { PasswordLoginScene } from '../../components/scenes/PasswordLoginScene'
import { Airship } from '../../components/services/AirshipInstance'
import { ReduxStore } from '../../components/services/ReduxStore'
import { FilledTextInput } from '../../components/themed/FilledTextInput'
import { Imports, useSelector } from '../../types/ReduxTypes'
import { mockCommand } from '../util/fakeTextField'
import { Instance } from '../util/readTree'
import { handOver, resetEventCount, typeText } from '../util/typeText'

/** Every commit of a field: the parent's value, and the field's own text. */
const mockCommits: Array<[string, string]> = []
jest.mock('../../hooks/useTextInputSync', () => {
  const React = jest.requireActual<typeof import('react')>('react')
  const { useTextInputSync } = jest.requireActual<
    typeof import('../../hooks/useTextInputSync')
  >('../../hooks/useTextInputSync')
  const useSpy: typeof useTextInputSync = (inputRef, value) => {
    const sync = useTextInputSync(inputRef, value)
    const text = sync.textProps.defaultValue
    React.useLayoutEffect(() => {
      mockCommits.push([value, text])
    }, [value, text])
    return sync
  }
  return { useTextInputSync: useSpy }
})

/** Answers when the test says so. */
let answer: (isAvailable: boolean) => void = () => {}
/** Refuses to answer when the test says so. */
let refuse: (error: unknown) => void = () => {}
const context = {
  fetchChallenge: jest.fn(
    async (): Promise<{ challengeId: string; challengeUri?: string }> => ({
      challengeId: 'made-up'
    })
  ),
  localUsers: [],
  usernameAvailable: jest.fn(
    async (_username: string, _opts: { challengeId?: string }) =>
      await new Promise<boolean>((resolve, reject) => {
        answer = resolve
        refuse = reject
      })
  ),
  watch: () => () => {}
}
const imports: Imports = {
  accountOptions: {},
  context: (context as unknown) as Imports['context'],
  experimentConfig: ({} as unknown) as Imports['experimentConfig'],
  onPerfEvent: () => {}
}

/** The scene that the real store has the app on. */
const CurrentScene: React.FC = () => {
  const scene = useSelector(state => state.scene)
  switch (scene.name) {
    case 'newAccountUsername':
      return (
        <NewAccountUsernameScene
          branding={{}}
          route={{ name: scene.name, params: scene.params }}
        />
      )
    case 'passwordLogin':
      return (
        <PasswordLoginScene
          branding={{}}
          route={{ name: scene.name, params: scene.params }}
        />
      )
  }
  return null
}

type SceneName = 'newAccountUsername' | 'passwordLogin'

const open = async (name: SceneName): Promise<void> => {
  render(
    <ReduxStore
      imports={imports}
      initialAction={{
        type: 'NAVIGATE',
        data: { name, params: { username: '' } }
      }}
    >
      <CurrentScene />
    </ReduxStore>
  )
  await act(async () => {})
}
/** The username is the first field of both scenes. */
const input = (): Instance => screen.UNSAFE_getAllByType('TextInput' as any)[0]
const shown = (): string => input().props.defaultValue

const type = (text: string): void => {
  typeText(input(), text)
}

/**
 * The phone's own side of the field. It takes keys at once, reports them when
 * JavaScript gets to it, and refuses a text that is older than its last key.
 */
const phone = { count: 0, cursor: 0, text: '' }
const pending: Array<{ count: number; cursor: number; text: string }> = []
/** Puts a text in place of the letters from `start` to `end`. */
const enter = (
  key: string,
  start: number = phone.cursor,
  end: number = start
): void => {
  phone.text = phone.text.slice(0, start) + key + phone.text.slice(end)
  phone.cursor = start + key.length
  phone.count += 1
  pending.push({ ...phone })
}
/** Reports the oldest keys together, before the screen renders any of them. */
const deliver = (events: number = pending.length): void => {
  const field = input()
  const tree = shown()
  let heard = 0
  act(() => {
    for (const event of pending.splice(0, events)) {
      handOver(field, event)
      heard = event.count
    }
  })
  for (const [count, text, start] of mockCommand.mock.calls.splice(0)) {
    if (count !== phone.count) continue
    phone.text = text
    phone.cursor = start
  }
  // React Native writes a text only when the prop changes. Both platforms
  // then keep the cursor's distance from the end:
  if (shown() !== tree && heard === phone.count) {
    phone.cursor += shown().length - phone.text.length
    phone.text = shown()
  }
}
/** What the scene holds, what the field shows, and what the phone shows. */
const texts = (): string[] => [
  mockCommits[mockCommits.length - 1][0],
  shown(),
  phone.text
]

beforeEach(() => {
  mockCommand.mockClear()
  context.usernameAvailable.mockClear()
  mockCommits.length = 0
  resetEventCount()
  pending.length = 0
  Object.assign(phone, { count: 0, cursor: 0, text: '' })
})

describe.each<SceneName>(['newAccountUsername', 'passwordLogin'])(
  'the username in %s',
  name => {
    const NAME = 'Madeup NAME'

    it('ends lower-case and whole, typed letter by letter', async () => {
      await open(name)
      mockCommits.length = 0
      for (const letter of NAME) type(shown() + letter)
      expect(shown()).toBe('madeup name')
      expect(mockCommits[mockCommits.length - 1]).toEqual([
        'madeup name',
        'madeup name'
      ])
      // Each text of the scene commits with the field's own report, which is
      // lower-case already:
      for (const [value, text] of mockCommits) expect(value).toBe(text)
    })

    it('ends lower-case and whole, typed ahead of what comes back', async () => {
      await open(name)
      // The native field refused each lower-case text, as it had newer keys:
      for (let i = 1; i <= NAME.length; ++i) type(NAME.slice(0, i))
      expect(shown()).toBe('madeup name')
    })

    it.each([
      ['the first letter', 0],
      ['a letter in the middle', 2],
      ['the last letter', 5]
    ])('takes back a capital typed over %s', async (_where, index) => {
      await open(name)
      enter('madeup')
      deliver()
      expect(texts()).toEqual(['madeup', 'madeup', 'madeup'])
      enter('madeup'[index].toUpperCase(), index, index + 1)
      deliver()
      expect(texts()).toEqual(['madeup', 'madeup', 'madeup'])
      // The cursor stays right after the letter:
      expect(phone.cursor).toBe(index + 1)
      enter('x')
      deliver()
      const longer = `${'madeup'.slice(0, index + 1)}x${'madeup'.slice(
        index + 1
      )}`
      expect(texts()).toEqual([longer, longer, longer])
    })

    it('takes back a paste or autofill that differs only in case', async () => {
      await open(name)
      enter('madeup')
      deliver()
      for (const text of ['MADEUP', 'Madeup']) {
        enter(text, 0, phone.text.length)
        deliver()
        expect(texts()).toEqual(['madeup', 'madeup', 'madeup'])
        expect(phone.cursor).toBe(6)
      }
    })

    it.each([1, 2, 3, 5])(
      'keeps fast typing with capitals, heard %s keys late',
      async lag => {
        await open(name)
        enter('madeup')
        deliver()
        // A capital over a letter, then more keys right behind it:
        enter('D', 2, 3)
        for (const key of 'XyZ NaMe') {
          enter(key)
          if (pending.length > lag) deliver(1)
        }
        while (pending.length > 0) deliver(1)
        const whole = 'madxyz nameeup'
        expect(texts()).toEqual([whole, whole, whole])
        expect(phone.cursor).toBe(11)
      }
    )

    it.each([1, 2, 3, 5])(
      'takes back capitals typed fast over the letters, heard %s keys late',
      async lag => {
        await open(name)
        enter('madeup')
        deliver()
        for (let i = 0; i < 6; ++i) {
          enter('MADEUP'[i], i, i + 1)
          if (pending.length > lag) deliver(1)
          // No older text was written over a key it has not heard yet:
          expect(phone.text.slice(0, i + 1)).toBe('MADEUP'.slice(0, i + 1))
        }
        while (pending.length > 0) deliver(1)
        expect(texts()).toEqual(['madeup', 'madeup', 'madeup'])
        expect(phone.cursor).toBe(6)
      }
    )

    it('keeps fast typing with capitals on a screen that renders late', async () => {
      await open(name)
      enter('madeup')
      deliver()
      enter('MADEUP', 0, 6)
      for (const key of 'NaMe') enter(key)
      // It hears the first ones together, and renders behind the rest:
      deliver(3)
      expect(phone.text).toBe('MADEUPNaMe')
      deliver()
      expect(texts()).toEqual(['madeupname', 'madeupname', 'madeupname'])
      // The same when the last keys change only the case:
      for (const [i, key] of ['N', 'A', 'M', 'E'].entries()) {
        enter(key, 6 + i, 7 + i)
      }
      deliver(2)
      expect(phone.text).toBe('madeupNAME')
      deliver()
      expect(texts()).toEqual(['madeupname', 'madeupname', 'madeupname'])
    })
  }
)

describe('NewAccountUsernameScene', () => {
  const settle = async (ms: number): Promise<void> => {
    await act(async () => {
      jest.advanceTimersByTime(ms)
    })
  }

  /** Opens a captcha, and gives the user's answer to it. */
  const show = jest.spyOn(Airship, 'show')
  beforeEach(() => {
    show.mockReset().mockResolvedValue(undefined)
  })
  afterAll(() => {
    show.mockRestore()
  })

  /** Whether Next leaves the scene. */
  const goesOn = (): boolean => {
    fireEvent.press(screen.getByText(lstrings.next_label))
    return screen.UNSAFE_queryByType(FilledTextInput) == null
  }

  it('shows the message of a short name, and drops it once the name is long enough', async () => {
    await open('newAccountUsername')
    type('a')
    expect(screen.getByText(lstrings.username_3_characters_error)).toBeTruthy()
    type('abc')
    expect(screen.queryByText(lstrings.username_3_characters_error)).toBeNull()
  })

  it('checks a name behind a spinner, and keeps the name', async () => {
    await open('newAccountUsername')
    const hasClearIcon = (): unknown =>
      screen.UNSAFE_getByType(FilledTextInput).props.clearIcon
    type('Madeup')
    expect(hasClearIcon()).toBe(true)
    expect(screen.UNSAFE_queryByType(ActivityIndicator)).toBeNull()
    await settle(500)
    expect(context.usernameAvailable).toHaveBeenCalledTimes(1)
    expect(screen.UNSAFE_getByType(ActivityIndicator)).toBeTruthy()
    // The spinner takes the clear icon's place:
    expect(hasClearIcon()).toBe(false)
    answer(true)
    await settle(500)
    expect(screen.UNSAFE_queryByType(ActivityIndicator)).toBeNull()
    expect(hasClearIcon()).toBe(true)
    expect(screen.getByText(lstrings.username_available)).toBeTruthy()
    expect(shown()).toBe('madeup')
    expect(goesOn()).toBe(true)
  })

  const makeChallengeError = (): ChallengeError =>
    new ChallengeError({
      challengeId: 'solved',
      challengeUri: 'https://challenge.example'
    })

  it.each([
    ['dismissed', undefined],
    ['wrongly answered', false]
  ])('checks again, not going on, after a %s captcha', async (_how, result) => {
    show.mockResolvedValueOnce(result)
    await open('newAccountUsername')
    context.usernameAvailable.mockRejectedValueOnce(makeChallengeError())
    type('madeup')
    await settle(500)
    expect(show).toHaveBeenCalledTimes(1)
    const { error, valid } = screen.UNSAFE_getByType(FilledTextInput).props
    expect([error, valid]).toEqual([lstrings.failed_captcha_error, undefined])
    expect(screen.UNSAFE_queryByType(ActivityIndicator)).toBeNull()
    // Next runs the check again, for the same name:
    expect(goesOn()).toBe(false)
    await settle(0)
    expect(context.usernameAvailable).toHaveBeenCalledTimes(2)
    expect(context.usernameAvailable.mock.calls[1][0]).toBe('madeup')
    expect(screen.UNSAFE_getByType(FilledTextInput).props.error).toBeUndefined()
    expect(screen.UNSAFE_getByType(ActivityIndicator)).toBeTruthy()
    // It waits for that answer:
    expect(goesOn()).toBe(false)
    await settle(0)
    expect(context.usernameAvailable).toHaveBeenCalledTimes(2)
    answer(true)
    await settle(500)
    expect(goesOn()).toBe(true)
  })

  it('checks once when Next is pressed twice before a render', async () => {
    await open('newAccountUsername')
    context.usernameAvailable.mockRejectedValueOnce(makeChallengeError())
    type('madeup')
    await settle(500)
    const { onSubmitEditing } = input().props
    act(() => {
      onSubmitEditing()
      onSubmitEditing()
    })
    await settle(0)
    expect(context.usernameAvailable).toHaveBeenCalledTimes(2)
  })

  it('checks nothing for a text that a newer one replaced before a render', async () => {
    await open('newAccountUsername')
    enter('mad')
    enter('', 2, 3)
    expect(phone.text).toBe('ma')
    deliver()
    await settle(500)
    expect(context.usernameAvailable).not.toHaveBeenCalled()
    expect(screen.UNSAFE_queryByType(ActivityIndicator)).toBeNull()
    expect(screen.getByText(lstrings.username_3_characters_error)).toBeTruthy()
  })

  it.each([
    ['too short', 'ma', lstrings.username_3_characters_error],
    ['empty', '', undefined],
    ['longer', 'madeup2', undefined]
  ])(
    'drops the answer for a name that is now %s',
    async (_what, text, message) => {
      await open('newAccountUsername')
      type('madeup')
      await settle(500)
      expect(screen.UNSAFE_getByType(ActivityIndicator)).toBeTruthy()
      type(text)
      answer(true)
      await settle(100)
      const { error, valid } = screen.UNSAFE_getByType(FilledTextInput).props
      expect([error, valid]).toEqual([message, undefined])
      expect(screen.UNSAFE_queryByType(ActivityIndicator)).toBeNull()
      expect(goesOn()).toBe(false)
    }
  )

  it('opens no captcha for a name that has changed', async () => {
    await open('newAccountUsername')
    type('madeup')
    await settle(500)
    type('madeup2')
    refuse(makeChallengeError())
    await settle(100)
    expect(show).not.toHaveBeenCalled()
    expect(context.usernameAvailable).toHaveBeenCalledTimes(1)
  })

  it('sends no name that changed behind its captcha', async () => {
    let solve: (result: boolean) => void = () => {}
    show.mockImplementationOnce(
      async () =>
        await new Promise<any>(resolve => {
          solve = resolve
        })
    )
    await open('newAccountUsername')
    context.usernameAvailable.mockRejectedValueOnce(makeChallengeError())
    type('madeup')
    await settle(500)
    expect(show).toHaveBeenCalledTimes(1)
    type('madeup2')
    solve(true)
    await settle(0)
    await settle(500)
    // The new name is checked with the challenge that was solved:
    expect(context.usernameAvailable.mock.calls.map(([name]) => name)).toEqual([
      'madeup',
      'madeup2'
    ])
    expect(context.usernameAvailable.mock.calls[1][1]).toEqual({
      challengeId: 'solved'
    })
  })

  it('opens no captcha for a check once the user has left', async () => {
    await open('newAccountUsername')
    type('madeup')
    await settle(500)
    screen.unmount()
    refuse(makeChallengeError())
    await settle(0)
    expect(show).not.toHaveBeenCalled()
  })

  it.each([
    ['opens the captcha it fetched in advance', false],
    ['opens no captcha it fetched in advance once the user has left', true]
  ])('%s', async (_what, hasLeft) => {
    let arrive: (challenge: {
      challengeId: string
      challengeUri: string
    }) => void = () => {}
    context.fetchChallenge.mockImplementationOnce(
      async () =>
        await new Promise(resolve => {
          arrive = resolve
        })
    )
    await open('newAccountUsername')
    if (hasLeft) screen.unmount()
    await act(async () =>
      arrive({
        challengeId: 'made-up',
        challengeUri: 'https://challenge.example'
      })
    )
    expect(show).toHaveBeenCalledTimes(hasLeft ? 0 : 1)
  })

  it('stays when a last key and Return arrive together', async () => {
    await open('newAccountUsername')
    type('madeup')
    await settle(500)
    answer(true)
    await settle(500)
    const field = input()
    act(() => {
      handOver(field, { count: 100, cursor: 7, text: 'madeup2' })
      field.props.onSubmitEditing()
    })
    await settle(0)
    // Still on the scene, which checks the new name:
    expect(shown()).toBe('madeup2')
    await settle(500)
    expect(context.usernameAvailable).toHaveBeenCalledTimes(2)
    expect(context.usernameAvailable.mock.calls[1][0]).toBe('madeup2')
    answer(true)
    await settle(500)
    act(() => input().props.onSubmitEditing())
    await settle(0)
    expect(screen.UNSAFE_queryByType(FilledTextInput)).toBeNull()
  })

  it('warns a developer that no challenge came in advance', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      context.fetchChallenge.mockRejectedValueOnce(new Error('made up'))
      await open('newAccountUsername')
      expect(warn.mock.calls).toEqual([
        ['Could not fetch a challenge in advance:', 'Error: made up']
      ])
      expect(screen.queryByText(/made up/)).toBeNull()
    } finally {
      warn.mockRestore()
    }
  })

  it('checks with a challenge that arrives while it waits to check', async () => {
    let arrive: (challenge: { challengeId: string }) => void = () => {}
    context.fetchChallenge.mockImplementationOnce(
      async () =>
        await new Promise(resolve => {
          arrive = resolve
        })
    )
    await open('newAccountUsername')
    type('madeup')
    await settle(200)
    await act(async () => arrive({ challengeId: 'late' }))
    await settle(300)
    expect(context.usernameAvailable.mock.calls).toEqual([
      ['madeup', { challengeId: 'late' }]
    ])
  })
})

describe('PasswordLoginScene', () => {
  it('hides what is typed as the password', async () => {
    await open('passwordLogin')
    const password = screen.getByTestId('passwordFormField.textInput')
    expect(password.props.secureTextEntry).toBe(true)
    fireEvent.changeText(password, 'made up')
    expect(
      screen.getByTestId('passwordFormField.textInput').props.defaultValue
    ).toBe('made up')
  })
})
