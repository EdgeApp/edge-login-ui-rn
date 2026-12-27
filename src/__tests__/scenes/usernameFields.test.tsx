import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import * as React from 'react'
import { ActivityIndicator } from 'react-native'

import { lstrings } from '../../common/locales/strings'
import { NewAccountUsernameScene } from '../../components/scenes/newAccount/NewAccountUsernameScene'
import { PasswordLoginScene } from '../../components/scenes/PasswordLoginScene'
import { ReduxStore } from '../../components/services/ReduxStore'
import { Imports, useSelector } from '../../types/ReduxTypes'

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
type Instance = typeof screen.root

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

beforeEach(() => {
  mockCommits.length = 0
  eventCount = 0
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
