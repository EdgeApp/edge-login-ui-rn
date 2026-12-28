import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import * as React from 'react'
import { ActivityIndicator } from 'react-native'

import { lstrings } from '../../common/locales/strings'
import { NewAccountUsernameScene } from '../../components/scenes/newAccount/NewAccountUsernameScene'
import { PasswordLoginScene } from '../../components/scenes/PasswordLoginScene'
import { ReduxStore } from '../../components/services/ReduxStore'
import { Imports, useSelector } from '../../types/ReduxTypes'
import { mockCommand } from '../util/fakeTextField'
import { Instance } from '../util/readTree'

jest.mock('react-native/Libraries/Utilities/codegenNativeCommands', () =>
  jest
    .requireActual<typeof import('../util/fakeTextField')>(
      '../util/fakeTextField'
    )
    .makeFakeNativeCommands()
)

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
const context = {
  fetchChallenge: async () => ({ challengeId: 'made-up' }),
  localUsers: [],
  usernameAvailable: jest.fn(
    async () =>
      await new Promise<boolean>(resolve => {
        answer = resolve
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
const CurrentScene = (): JSX.Element | null => {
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

let eventCount = 0
const type = (text: string): void => {
  const { onChange, onChangeText } = input().props
  eventCount += 1
  const selection = { start: text.length, end: text.length }
  act(() => {
    onChange({ nativeEvent: { eventCount, selection, text } })
    onChangeText(text)
  })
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
  const { onChange, onChangeText } = input().props
  const tree = shown()
  let heard = 0
  act(() => {
    for (const { count, cursor, text } of pending.splice(0, events)) {
      const selection = { start: cursor, end: cursor }
      onChange({ nativeEvent: { eventCount: count, selection, text } })
      onChangeText(text)
      heard = count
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
  mockCommits.length = 0
  eventCount = 0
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
      // The scene never commits a text later than the field's own report:
      for (const [value, text] of mockCommits) {
        expect(value).toBe(text.toLowerCase())
      }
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
          // Nothing it wrote is newer than the phone's own keys:
          expect(phone.text.slice(0, i + 1).toLowerCase()).toBe(
            'madeup'.slice(0, i + 1)
          )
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

  it('shows the message of a short name, and swaps it on the next key', async () => {
    await open('newAccountUsername')
    type('a')
    expect(screen.getByText(lstrings.username_3_characters_error)).toBeTruthy()
    type('abc')
    expect(screen.queryByText(lstrings.username_3_characters_error)).toBeNull()
  })

  it('checks a name behind a spinner, and keeps the name', async () => {
    await open('newAccountUsername')
    type('Madeup')
    expect(screen.UNSAFE_queryByType(ActivityIndicator)).toBeNull()
    await settle(500)
    expect(context.usernameAvailable).toHaveBeenCalledTimes(1)
    expect(screen.UNSAFE_getByType(ActivityIndicator)).toBeTruthy()
    answer(true)
    await settle(500)
    expect(screen.UNSAFE_queryByType(ActivityIndicator)).toBeNull()
    expect(screen.getByText(lstrings.username_available)).toBeTruthy()
    expect(shown()).toBe('madeup')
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
