import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import * as React from 'react'
import { Text } from 'react-native'
import { makeMutable } from 'react-native-reanimated'

import type { AnimatedIconComponent } from '../../components/icons/ThemedIcons'
import { getTheme } from '../../components/services/ThemeContext'
import {
  SimpleTextInput,
  SimpleTextInputProps,
  SimpleTextInputRef
} from '../../components/themed/SimpleTextInput'
import { mockCommand, setReducedMotion } from '../util/fakeTextField'
import { around, Instance, native, styleOf } from '../util/readTree'
import { handOver } from '../util/typeText'

jest.mock('react-native/Libraries/Utilities/codegenNativeCommands', () =>
  jest
    .requireActual<typeof import('../util/fakeTextField')>(
      '../util/fakeTextField'
    )
    .makeFakeNativeCommands()
)

const SearchIcon: AnimatedIconComponent = () => <Text testID="searchIcon" />

const ref = React.createRef<SimpleTextInputRef>()
let held = ''

type ScreenProps = Partial<SimpleTextInputProps> & {
  /** What the screen sets itself. */
  text?: string
}

/** A screen that holds the text, as every screen with a field does. */
const Screen: React.FC<ScreenProps> = (props: ScreenProps) => {
  const { text = '', onChangeText, ...rest } = props
  const [value, setValue] = React.useState(text)
  React.useEffect(() => {
    setValue(text)
  }, [text])
  held = value
  return (
    <SimpleTextInput
      {...rest}
      ref={ref}
      iconComponent={SearchIcon}
      placeholder="Label"
      testID="field"
      value={value}
      onChangeText={text => {
        setValue(text)
        onChangeText?.(text)
      }}
    />
  )
}

const input = (): Instance => screen.getByTestId('field.textInput')
const shown = (): string => input().props.defaultValue
const press = (id: string): void => {
  fireEvent.press(screen.getByTestId(id))
}

/** The clear icon's glyph, whose box makes room for it. */
const clearGlyph = (): Instance =>
  screen
    .getByTestId('field.clearIcon')
    .findAll(node => (node.type as unknown) === 'Text')[0]

interface Part {
  size: number
  opacity: number
}
interface Frame {
  search: Part
  clear: Part
  placeholder: number
  border: string
  text: string
}
const partOf = (instance: Instance): Part => {
  const { opacity, width } = styleOf(instance)
  return { opacity, size: width }
}
const frame = (): Frame => ({
  search: partOf(around(screen.getByTestId('searchIcon'), 'width')),
  clear: partOf(around(clearGlyph(), 'width')),
  placeholder: styleOf(screen.getByText('Label')).opacity,
  border: styleOf(around(input(), 'borderColor')).borderColor,
  text: styleOf(input()).color
})
const frames = (ms: number = 900): Frame[] => {
  const out = [frame()]
  for (let i = 0; i < ms; i += 16) {
    act(() => {
      jest.advanceTimersByTime(16)
    })
    out.push(frame())
  }
  return out
}

const focus = (): void => {
  fireEvent(input(), 'focus')
}
const blur = (): void => {
  fireEvent(input(), 'blur')
}

beforeEach(() => {
  setReducedMotion(false)
  mockCommand.mockClear()
})

describe('SimpleTextInput', () => {
  it('shows what is typed and what the screen sets, without setNativeProps', () => {
    render(<Screen />)
    native().setNativeProps.mockClear()
    fireEvent.changeText(input(), 'abc')
    expect([held, shown()]).toEqual(['abc', 'abc'])
    screen.rerender(<Screen text="from the screen" />)
    expect([held, shown()]).toEqual(['from the screen', 'from the screen'])
    screen.rerender(<Screen text="from the screen" disabled />)
    expect(shown()).toBe('from the screen')
    screen.rerender(<Screen text="" disabled />)
    expect([held, shown()]).toEqual(['', ''])
    expect(native().setNativeProps).not.toHaveBeenCalled()
  })

  it('keeps a text typed after mounting when it is disabled', () => {
    render(<Screen text="500" />)
    expect(shown()).toBe('500')
    fireEvent.changeText(input(), '5001')
    screen.rerender(<Screen text="500" disabled />)
    expect(shown()).toBe('5001')
  })

  it.each([false, true])('clears, with blurOnClear %s', blurOnClear => {
    const onChangeText = jest.fn()
    const onClear = jest.fn()
    render(
      <Screen
        blurOnClear={blurOnClear}
        text="abc"
        onChangeText={onChangeText}
        onClear={onClear}
      />
    )
    native().clear.mockClear()
    native().blur.mockClear()
    press('field.clearIcon')
    expect([held, shown()]).toEqual(['', ''])
    expect(onChangeText.mock.calls).toEqual([['']])
    expect(onClear).toHaveBeenCalledTimes(1)
    expect(native().clear).toHaveBeenCalledTimes(1)
    expect(native().blur).toHaveBeenCalledTimes(blurOnClear ? 1 : 0)
  })

  it.each(['abc', ''])('blurs only after it cleared "%s"', text => {
    const calls: string[] = []
    render(
      <Screen
        blurOnClear
        text={text}
        onChangeText={() => calls.push('report')}
      />
    )
    native().clear.mockImplementationOnce(() => calls.push('clear'))
    native().blur.mockImplementationOnce(() => calls.push('blur'))
    press('field.clearIcon')
    expect(calls).toEqual(['clear', 'report', 'blur'])
  })

  // React Native's own clear has the count of the last commit, which the native
  // field refuses here, so the hook sends one with the latest count:
  it('sends a clear that comes with keys still waiting to render', () => {
    render(<Screen />)
    const field = input()
    act(() => {
      handOver(field, { count: 1, cursor: 1, text: 'a' })
      handOver(field, { count: 2, cursor: 2, text: 'ab' })
      ref.current!.clear()
    })
    expect([held, shown()]).toEqual(['', ''])
    expect(mockCommand.mock.calls).toEqual([[2, '', 0, 0]])
  })

  it('does not blur for a clear of a text the screen does not have yet', () => {
    render(<SimpleTextInput testID="field" value="" />)
    native().blur.mockClear()
    // Not even while the text waits to render:
    act(() => {
      fireEvent.changeText(input(), 'abc')
      press('field.clearIcon')
    })
    expect(native().blur).not.toHaveBeenCalled()
    press('field.clearIcon')
    expect(native().blur).toHaveBeenCalledTimes(1)
  })

  it('stays empty when the screen clears it as it hears a text', () => {
    render(
      <Screen
        onChangeText={text => {
          if (text !== '') ref.current!.clear()
        }}
      />
    )
    fireEvent.changeText(input(), 'abc')
    expect([held, shown()]).toEqual(['', ''])
  })

  it("has the ref's methods", () => {
    render(<Screen text="abc" />)
    const mocks = native()
    mocks.focus.mockClear()
    mocks.blur.mockClear()
    mocks.setNativeProps.mockClear()
    act(() => {
      const field = ref.current!
      field.focus()
      field.blur()
      field.setNativeProps({ opacity: 1 })
      mocks.isFocused.mockReturnValueOnce(true)
      expect(field.isFocused()).toBe(true)
      field.clear()
    })
    expect(mocks.focus).toHaveBeenCalledTimes(1)
    expect(mocks.blur).toHaveBeenCalledTimes(1)
    expect(mocks.setNativeProps.mock.calls).toEqual([[{ opacity: 1 }]])
    expect([held, shown()]).toEqual(['', ''])

    // A press on the box focuses the field, unless it is disabled:
    press('field')
    expect(mocks.focus).toHaveBeenCalledTimes(2)
    screen.rerender(<Screen text="abc" disabled />)
    press('field')
    expect(mocks.focus).toHaveBeenCalledTimes(2)
  })

  it('passes the events on', () => {
    const calls: string[] = []
    render(
      <Screen
        text="abc"
        onBlur={() => calls.push('blur')}
        onFocus={() => calls.push('focus')}
        onSubmitEditing={() => calls.push('submit')}
      />
    )
    focus()
    fireEvent(input(), 'submitEditing')
    blur()
    expect(calls).toEqual(['focus', 'submit', 'blur'])
  })

  it('ignores an older text that commits after newer typing', () => {
    // A field whose screen is as late as each `rerender` makes it:
    const lateField = (value: string): React.ReactElement => (
      <SimpleTextInput testID="field" value={value} />
    )
    render(lateField(''))
    for (const text of ['P', 'Pi', 'Pir']) fireEvent.changeText(input(), text)
    for (const text of ['P', 'Pi', 'Pir']) {
      screen.rerender(lateField(text))
      expect(shown()).toBe('Pir')
    }
    screen.rerender(lateField('own'))
    expect(shown()).toBe('own')
  })

  it('takes a missing text as an empty one', () => {
    // As untyped data can hand over:
    const missing = (undefined as unknown) as string
    render(<SimpleTextInput testID="field" value={missing} />)
    expect(shown()).toBe('')
  })

  it('hands its other props to the native field', () => {
    const nativeProps = {
      autoCapitalize: 'words',
      autoCorrect: false,
      autoFocus: true,
      blurOnSubmit: false,
      inputAccessoryViewID: 'accessory',
      keyboardType: 'email-address',
      maxLength: 5,
      returnKeyType: 'next',
      secureTextEntry: true
    } as const
    render(<Screen {...nativeProps} />)
    expect(input().props).toMatchObject(nativeProps)
  })

  const last = (list: Frame[]): Frame => list[list.length - 1]
  const sizes = (list: Frame[], part: 'search' | 'clear'): number[] =>
    list.map(frame => frame[part].size)
  /** The size of an icon. */
  const REM = getTheme().rem(1)

  it('sizes its text and placeholder by scale', () => {
    const fontSizes = (): number[] =>
      [input(), screen.getByText('Label')].map(
        instance => styleOf(instance).fontSize
      )
    render(<Screen />)
    expect(fontSizes()).toEqual([REM, REM])
    screen.unmount()
    render(<Screen scale={makeMutable(0.75)} />)
    expect(fontSizes()).toEqual([0.75 * REM, 0.75 * REM])
  })

  it('leaves no room for an icon it does not have', () => {
    render(<SimpleTextInput testID="field" value="" />)
    // The icon's room is the first thing in the box:
    const [iconRoom] = around(input(), 'borderColor').findAll(
      node => typeof node.type === 'string' && styleOf(node).width != null
    )
    expect(styleOf(iconRoom).width).toBe(0)
  })

  it('moves the icons when a text comes or goes without the focus', () => {
    render(<Screen />)
    expect(frame()).toMatchObject({
      search: { size: REM },
      clear: { size: 0, opacity: 0 },
      placeholder: 1
    })
    screen.rerender(<Screen text="set" />)
    const coming = frames()
    expect(new Set(sizes(coming, 'search')).size).toBeGreaterThan(10)
    for (const { clear, search } of coming) {
      expect(clear.size).toBeCloseTo(REM - search.size)
    }
    expect(last(coming)).toMatchObject({
      search: { size: 0, opacity: 0 },
      clear: { size: REM },
      placeholder: 0
    })

    press('field.clearIcon')
    const going = frames()
    expect(new Set(sizes(going, 'clear')).size).toBeGreaterThan(10)
    expect(last(going)).toMatchObject({
      search: { size: REM },
      clear: { size: 0 },
      placeholder: 1
    })
  })

  it('starts with the look of the text it mounts with', () => {
    render(<Screen text="500" />)
    const all = frames(400)
    for (const now of all) expect(now).toEqual(all[0])
    expect(all[0]).toMatchObject({
      search: { size: 0 },
      clear: { size: REM },
      placeholder: 0
    })
  })

  it('looks filled with a typed text that the screen does not have yet', () => {
    render(<Screen text="abc" />)
    const filled = frame()
    screen.unmount()
    render(
      <SimpleTextInput
        iconComponent={SearchIcon}
        placeholder="Label"
        testID="field"
        value=""
      />
    )
    focus()
    fireEvent.changeText(input(), 'abc')
    blur()
    expect(last(frames())).toEqual(filled)
  })

  it('mounts disabled in its disabled look', () => {
    render(<Screen />)
    const enabled = frame()
    screen.unmount()
    render(<Screen disabled />)
    expect(input().props.accessibilityState).toEqual({ disabled: true })
    const all = frames(400)
    for (const now of all) expect(now).toEqual(all[0])
    expect(all[0].border).not.toBe(enabled.border)
    expect(all[0].text).not.toBe(enabled.text)
  })

  it('moves the icons with the focus, and keeps the placeholder', () => {
    render(<Screen />)
    focus()
    const focusing = frames()
    expect(new Set(sizes(focusing, 'clear')).size).toBeGreaterThan(10)
    for (const { placeholder } of focusing) expect(placeholder).toBe(1)
    expect(last(focusing)).toMatchObject({
      search: { size: 0 },
      clear: { size: REM }
    })
    // It keeps its focused look for a moment after a blur:
    const focused = frame()
    blur()
    for (const now of frames(96)) expect(now).toEqual(focused)
    expect(last(frames())).toMatchObject({
      search: { size: REM },
      clear: { size: 0 }
    })
  })

  it('moves the same under Reduce Motion', () => {
    const film = (reducedMotion: boolean): Frame[] => {
      setReducedMotion(reducedMotion)
      render(<Screen />)
      const steps: Array<() => void> = [
        focus,
        blur,
        () => screen.rerender(<Screen text="set" />),
        focus,
        () => press('field.clearIcon'),
        blur,
        () => screen.rerender(<Screen disabled />)
      ]
      const all = steps.flatMap(step => {
        step()
        return frames()
      })
      screen.unmount()
      return all
    }
    const reduced = film(true)
    const between = (read: (frame: Frame) => unknown): number =>
      new Set(reduced.map(read)).size
    expect(between(frame => frame.search.size)).toBeGreaterThan(10)
    expect(between(frame => frame.clear.size)).toBeGreaterThan(10)
    expect(between(frame => frame.placeholder)).toBeGreaterThan(10)
    expect(between(frame => frame.text)).toBeGreaterThan(10)
    expect(reduced).toEqual(film(false))
  })
})
