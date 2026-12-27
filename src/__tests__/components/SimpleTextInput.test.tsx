import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import * as React from 'react'
import { StyleSheet, Text, TextInput } from 'react-native'

import type { AnimatedIconComponent } from '../../components/icons/ThemedIcons'
import { getTheme } from '../../components/services/ThemeContext'
import {
  SimpleTextInput,
  SimpleTextInputProps,
  SimpleTextInputRef
} from '../../components/themed/SimpleTextInput'

let mockReducedMotion = false
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual<object>('react-native-reanimated'),
  __esModule: true,
  useReducedMotion: () => mockReducedMotion
}))
const { ReducedMotionManager } = jest.requireActual<{
  ReducedMotionManager: { setEnabled: (enabled: boolean) => void }
}>('react-native-reanimated/lib/module/ReducedMotion')
/** Both what the field asks for, and what Reanimated follows by itself. */
const setReducedMotion = (enabled: boolean): void => {
  mockReducedMotion = enabled
  ReducedMotionManager.setEnabled(enabled)
}

const SearchIcon: AnimatedIconComponent = () => <Text testID="searchIcon" />

const ref = React.createRef<SimpleTextInputRef>()
let held = ''

type ScreenProps = Partial<SimpleTextInputProps> & {
  /** What the screen sets itself. */
  text?: string
}

/** A screen that holds the text, as every screen with a field does. */
const Screen = (props: ScreenProps): JSX.Element => {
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

type Instance = typeof screen.root

const input = (): Instance => screen.getByTestId('field.textInput')
const shown = (): string => input().props.defaultValue
const press = (id: string): void => {
  fireEvent.press(screen.getByTestId(id))
}

/**
 * The style of an element on this frame. `getAnimatedStyle` cannot read those
 * of `styled`, which have several parts.
 */
const styleOf = (instance: Instance): Record<string, any> => {
  const { jestAnimatedStyle, jestInlineStyle, style } = instance.props
  return {
    ...(StyleSheet.flatten(jestInlineStyle ?? style) as object),
    ...jestAnimatedStyle?.value
  }
}
/** The closest element around one whose style has a width. */
const sideOf = (instance: Instance): Instance => {
  let node = instance
  while (typeof node.type !== 'string' || styleOf(node).width == null) {
    node = node.parent!
  }
  return node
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
  text: number
}
const partOf = (instance: Instance): Part => {
  const { opacity, width } = styleOf(instance)
  return { opacity, size: width }
}
const frame = (): Frame => ({
  search: partOf(sideOf(screen.getByTestId('searchIcon'))),
  clear: partOf(sideOf(clearGlyph())),
  placeholder: styleOf(screen.getByText('Label')).opacity,
  text: styleOf(input()).opacity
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
})

type NativeMethods = Record<
  'blur' | 'clear' | 'focus' | 'isFocused' | 'setNativeProps',
  jest.Mock
>
/** The native field's own methods, which the Jest preset mocks. */
const native = (): NativeMethods =>
  (screen.UNSAFE_getByType(TextInput).instance as unknown) as NativeMethods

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
    fireEvent.changeText(input(), 'a')
    fireEvent.changeText(input(), 'ab')
    screen.rerender(lateField('a'))
    expect(shown()).toBe('ab')
    screen.rerender(lateField('ab'))
    screen.rerender(lateField('own'))
    expect(shown()).toBe('own')
  })

  const last = (list: Frame[]): Frame => list[list.length - 1]
  const sizes = (list: Frame[], part: 'search' | 'clear'): number[] =>
    list.map(frame => frame[part].size)
  /** The size of an icon. */
  const REM = getTheme().rem(1)

  it('moves the icons when a text comes or goes without the focus', () => {
    render(<Screen />)
    expect(frame()).toEqual({
      search: { size: REM, opacity: 1 },
      clear: { size: 0, opacity: 0 },
      placeholder: 1,
      text: 1
    })
    screen.rerender(<Screen text="set" />)
    const coming = frames()
    expect(new Set(sizes(coming, 'search')).size).toBeGreaterThan(10)
    for (const { clear, search, text } of coming) {
      expect(clear.size).toBeCloseTo(REM - search.size)
      expect(text).toBe(1)
    }
    expect(last(coming)).toEqual({
      search: { size: 0, opacity: 0 },
      clear: { size: REM, opacity: 1 },
      placeholder: 0,
      text: 1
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
    blur()
    expect(last(frames())).toMatchObject({
      search: { size: REM },
      clear: { size: 0 }
    })
  })

  describe('under Reduce Motion', () => {
    beforeEach(() => {
      setReducedMotion(true)
    })

    /** What changed its place between two frames was hidden in both. */
    const expectNoVisibleMove = (all: Frame[]): void => {
      for (let i = 1; i < all.length; ++i) {
        const [before, after] = [all[i - 1], all[i]]
        for (const part of ['search', 'clear'] as const) {
          expect([0, REM]).toContain(after[part].size)
          if (before[part].size === after[part].size) continue
          for (const now of [before, after]) {
            expect(now[part].opacity).toBe(0)
            expect([now.text, now.placeholder]).toEqual([0, 0])
          }
        }
      }
      expect(last(all).text).toBe(1)
    }
    const steps = (all: Frame[]): number => new Set(sizes(all, 'clear')).size

    it.each(['', 'abc'])('focus and blur, with the text "%s"', text => {
      render(<Screen text={text} />)
      for (const act of [focus, blur]) {
        act()
        const all = frames()
        expectNoVisibleMove(all)
        expect(steps(all)).toBe(text === '' ? 2 : 1)
      }
    })

    it('a text set and cleared', () => {
      render(<Screen />)
      screen.rerender(<Screen text="set" />)
      const coming = frames()
      expectNoVisibleMove(coming)
      expect(steps(coming)).toBe(2)
      press('field.clearIcon')
      const going = frames()
      expectNoVisibleMove(going)
      expect(steps(going)).toBe(2)
    })

    it('typing in a focused field, whose letters never fade', () => {
      render(<Screen />)
      focus()
      frames()
      for (const text of ['a', 'ab', '', 'b']) {
        fireEvent.changeText(input(), text)
        for (const frame of frames(320)) {
          expect(frame.text).toBe(1)
          expect(frame.clear).toEqual({ opacity: 1, size: REM })
        }
      }
    })
  })
})
