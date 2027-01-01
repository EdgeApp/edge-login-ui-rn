import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import * as React from 'react'
import { ActivityIndicator, Text } from 'react-native'
import { LayoutAnimationConfig, makeMutable } from 'react-native-reanimated'

import {
  AnimatedIconComponent,
  EyeIconAnimated
} from '../../components/icons/ThemedIcons'
import { getTheme } from '../../components/services/ThemeContext'
import {
  FilledTextInput,
  FilledTextInputProps,
  FilledTextInputRef
} from '../../components/themed/FilledTextInput'
import { EN_US_LOCALE, setIntlLocale } from '../../locales/intl'
import { mockCommand, setReducedMotion } from '../util/fakeTextField'
import { around, Instance, native, styleOf } from '../util/readTree'
import { resetEventCount, typeText } from '../util/typeText'

/** Holds what the animation thread has to say to JavaScript, while it is set. */
const mockWaiting: { current?: Array<() => void> } = {}
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual<any>('react-native-reanimated')
  return Object.defineProperty(Object.create(actual), 'runOnJS', {
    value: (fn: () => void) => () => {
      if (mockWaiting.current == null) actual.runOnJS(fn)()
      else mockWaiting.current.push(fn)
    }
  })
})

const LeftIcon: AnimatedIconComponent = () => <Text testID="leftIcon" />

type FieldProps = Partial<FilledTextInputProps>

const ref = React.createRef<FilledTextInputRef>()
let held = ''

type ScreenProps = FieldProps & {
  /** What the screen makes of a typed text. */
  reformat?: (text: string) => string
  /** What the screen sets itself. */
  text?: string
}

/** A screen that holds the text, as every screen with a field does. */
const Screen: React.FC<ScreenProps> = (props: ScreenProps) => {
  const { onChangeText, reformat = text => text, text = '', ...rest } = props
  const [value, setValue] = React.useState(text)
  React.useEffect(() => {
    setValue(text)
  }, [text])
  held = value
  return (
    <FilledTextInput
      {...rest}
      ref={ref}
      testID="field"
      value={value}
      onChangeText={text => {
        setValue(reformat(text))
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
const focus = (): void => {
  fireEvent(input(), 'focus')
}
const blur = (): void => {
  fireEvent(input(), 'blur')
}

const type = (text: string, cursor?: number): void => {
  typeText(input(), text, cursor)
}

/** The elements directly inside one, without the components between them. */
const childrenOf = (instance: Instance): Instance[] =>
  instance.children.reduce<Instance[]>(
    (out, child) =>
      typeof child === 'string'
        ? out
        : out.concat(
            typeof child.type === 'string' ? child : childrenOf(child)
          ),
    []
  )
/** How visible an element is, with everything around it. */
const visibility = (instance: Instance): number => {
  let out = 1
  for (let node: Instance | null = instance; node != null; node = node.parent) {
    if (typeof node.type === 'string') out *= styleOf(node).opacity ?? 1
  }
  return out
}
const spinnerSlotWidth = (): unknown =>
  styleOf(around(screen.UNSAFE_getByType(ActivityIndicator), 'overflow')).width

const advance = (ms: number): void => {
  act(() => {
    jest.advanceTimersByTime(ms)
  })
}
/** What `read` gives on every frame. */
function frames<T>(read: () => T, ms: number = 900): T[] {
  const out = [read()]
  for (let i = 0; i < ms; i += 16) {
    advance(16)
    out.push(read())
  }
  return out
}
function last<T>(list: T[]): T {
  return list[list.length - 1]
}

/** Lays the spinner out, which Jest does not do. */
const measureSpinner = (): void => {
  let node: Instance | null = screen.UNSAFE_getByType(ActivityIndicator)
  while (node != null && node.props.onLayout == null) node = node.parent
  fireEvent(node!, 'layout', { nativeEvent: { layout: { width: 20 } } })
}

beforeEach(() => {
  setReducedMotion(false)
  mockCommand.mockClear()
  resetEventCount()
})

describe('FilledTextInput', () => {
  describe('text', () => {
    it('shows what is typed and what the screen sets', () => {
      render(<Screen />)
      native().setNativeProps.mockClear()
      type('abc')
      expect([held, shown()]).toEqual(['abc', 'abc'])
      screen.rerender(<Screen text="from the screen" />)
      expect([held, shown()]).toEqual(['from the screen', 'from the screen'])
      screen.rerender(<Screen text="from the screen" disabled />)
      expect(shown()).toBe('from the screen')
      expect(input().props.editable).toBe(false)
      expect(input().props.accessibilityState).toEqual({ disabled: true })
      screen.rerender(<Screen text="" />)
      expect([held, shown()]).toEqual(['', ''])
      expect(native().setNativeProps).not.toHaveBeenCalled()
      expect(mockCommand).not.toHaveBeenCalled()
    })

    it('shows what a screen makes of the typed text', () => {
      render(<Screen reformat={text => text.toUpperCase()} />)
      type('a')
      type('Ab')
      expect([held, shown()]).toEqual(['AB', 'AB'])
    })

    it('shows and hands over what transformInput makes of a text', () => {
      const onChangeText = jest.fn()
      const transformInput = (text: string): string =>
        text.replace(/[^0-9]/g, '')
      render(
        <Screen transformInput={transformInput} onChangeText={onChangeText} />
      )
      type('1')
      type('1a')
      expect([held, shown()]).toEqual(['1', '1'])
      // The tree holds that text already, so a command takes the letter back:
      expect(mockCommand.mock.calls).toEqual([[2, '1', 1, 1]])
      type('12')
      expect(onChangeText.mock.calls).toEqual([['1'], ['1'], ['12']])
    })

    it('keeps newer letters when a late screen echoes a transformed text', () => {
      const lateField = (value: string): React.ReactElement => (
        <FilledTextInput
          testID="field"
          transformInput={text => text.toLowerCase()}
          value={value}
        />
      )
      render(lateField(''))
      for (const text of ['A', 'aB', 'abC']) type(text)
      for (const text of ['a', 'ab', 'abc']) {
        screen.rerender(lateField(text))
        expect(shown()).toBe('abc')
      }
      expect(mockCommand).not.toHaveBeenCalled()
      type('ABC')
      expect(shown()).toBe('abc')
      expect(mockCommand.mock.calls).toEqual([[4, 'abc', 3, 3]])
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
      const mocks = native()
      mocks.blur.mockClear()
      mocks.clear.mockClear()
      press('field.clearIcon')
      expect([held, shown()]).toEqual(['', ''])
      expect(onChangeText.mock.calls).toEqual([['']])
      expect(onClear).toHaveBeenCalledTimes(1)
      expect(mocks.clear).toHaveBeenCalledTimes(1)
      expect(mocks.blur).toHaveBeenCalledTimes(blurOnClear ? 1 : 0)
      // The icon of an empty field always blurs it:
      mocks.blur.mockClear()
      press('field.clearIcon')
      expect(mocks.blur).toHaveBeenCalledTimes(1)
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

    it("has the ref's methods and passes the events on", () => {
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

    it("goes by the field's own text while the screen is late", () => {
      render(<FilledTextInput testID="field" value="" />)
      const mocks = native()
      mocks.blur.mockClear()
      // It comes while the text still waits to render:
      act(() => {
        type('abc')
        press('field.clearIcon')
      })
      expect(mocks.blur).not.toHaveBeenCalled()
      // An empty field's clear icon blurs it:
      press('field.clearIcon')
      expect(mocks.blur).toHaveBeenCalledTimes(1)
    })

    it('stays empty when the screen clears it as it hears a text', () => {
      render(
        <Screen
          onChangeText={text => {
            if (text !== '') ref.current!.clear()
          }}
        />
      )
      type('abc')
      expect([held, shown()]).toEqual(['', ''])
    })

    it('leaves selecting the text on focus to the native field', () => {
      render(<Screen selectTextOnFocus text="abc" />)
      expect(input().props.selectTextOnFocus).toBe(true)
      native().setNativeProps.mockClear()
      focus()
      type('x')
      expect([held, shown()]).toEqual(['x', 'x'])
      expect(native().setNativeProps).not.toHaveBeenCalled()
    })
  })

  it.each([false, true])(
    'takes a missing text as an empty one, with numeric %s',
    numeric => {
      // As untyped data can hand over:
      const missing = (undefined as unknown) as string
      render(
        <FilledTextInput
          maxLength={5}
          numeric={numeric}
          testID="field"
          value={missing}
        />
      )
      expect(shown()).toBe('')
      expect(screen.getByText('5')).toBeTruthy()
    }
  )

  describe('numbers', () => {
    const typeAll = (texts: string[]): string[] =>
      texts.map(text => {
        type(text)
        return shown()
      })

    it('adds separators and hands a plain number to the screen', () => {
      render(<Screen numeric />)
      expect(typeAll(['1', '12', '123', '1234'])).toEqual([
        '1',
        '12',
        '123',
        '1,234'
      ])
      expect(held).toBe('1234')
      expect(typeAll(['1,234.', '1,234.5', '1,234.50'])).toEqual([
        '1,234.',
        '1,234.5',
        '1,234.50'
      ])
      expect(held).toBe('1234.50')
      expect(typeAll([''])).toEqual([''])
      expect(held).toBe('')
      expect(mockCommand).not.toHaveBeenCalled()
    })

    it('formats what the screen sets, with minimum and maximum decimals', () => {
      render(<Screen numeric minDecimals={2} maxDecimals={3} text="1234" />)
      expect(shown()).toBe('1,234.00')
      screen.rerender(
        <Screen numeric minDecimals={2} maxDecimals={3} text="0.12345" />
      )
      expect(shown()).toBe('0.123')
    })

    it('adds the minimum decimals to what is typed, on the screen too', () => {
      render(<Screen numeric minDecimals={2} />)
      expect(typeAll(['1', '12.00', '1,234.5'])).toEqual([
        '1.00',
        '12.00',
        '1,234.50'
      ])
      expect(held).toBe('1234.50')
    })

    it('takes back a rejected character, and puts the cursor back', () => {
      const onChangeText = jest.fn()
      render(<Screen numeric text="1234.5" onChangeText={onChangeText} />)
      type('1,234.5x')
      expect([held, shown()]).toEqual(['1234.5', '1,234.5'])
      expect(mockCommand.mock.calls).toEqual([[1, '1,234.5', 7, 7]])
      // A second separator, typed after the 2:
      type('1,2.34.5', 4)
      expect([held, shown()]).toEqual(['1234.5', '1,234.5'])
      expect(mockCommand.mock.calls.slice(1)).toEqual([[2, '1,234.5', 3, 3]])
      expect(onChangeText).not.toHaveBeenCalled()
    })

    it('takes back every extra decimal', () => {
      const onChangeText = jest.fn()
      render(<Screen numeric maxDecimals={2} onChangeText={onChangeText} />)
      type('1.23')
      type('1.234')
      type('1.235')
      expect([held, shown()]).toEqual(['1.23', '1.23'])
      expect(onChangeText.mock.calls).toEqual([['1.23']])
      expect(mockCommand.mock.calls).toEqual([
        [2, '1.23', 4, 4],
        [3, '1.23', 4, 4]
      ])
    })

    it('hands over the cut number of a paste', () => {
      render(<Screen numeric maxDecimals={2} />)
      type('1234.5678')
      expect([held, shown()]).toEqual(['1234.56', '1,234.56'])
    })

    it.each(['0x1234', '0b11', '+5', '1e5', 'Infinity'])(
      'takes back a pasted %s, which is no plain number',
      pasted => {
        const onChangeText = jest.fn()
        render(
          <Screen
            numeric
            maxDecimals={2}
            text="12.5"
            onChangeText={onChangeText}
          />
        )
        type(pasted)
        expect([held, shown()]).toEqual(['12.5', '12.5'])
        expect(onChangeText).not.toHaveBeenCalled()
      }
    )

    it('takes back a lone minus sign', () => {
      const onChangeText = jest.fn()
      render(<Screen numeric text="12.5" onChangeText={onChangeText} />)
      type('-')
      expect([held, shown()]).toEqual(['12.5', '12.5'])
      expect(onChangeText).not.toHaveBeenCalled()
    })

    it('hands over a plain number where the comma is the decimal separator', () => {
      setIntlLocale({
        localeIdentifier: 'de_DE',
        decimalSeparator: ',',
        groupingSeparator: '.'
      })
      try {
        render(<Screen numeric />)
        expect(typeAll(['1234', '1.234,', '1.234,5'])).toEqual([
          '1.234',
          '1.234,',
          '1.234,5'
        ])
        expect(held).toBe('1234.5')
        screen.rerender(<Screen numeric text="6789.25" />)
        expect(shown()).toBe('6.789,25')
        expect(mockCommand).not.toHaveBeenCalled()
      } finally {
        setIntlLocale(EN_US_LOCALE)
      }
    })

    it('takes a negative number, and one that starts with its point', () => {
      render(<Screen numeric maxDecimals={2} />)
      expect(typeAll(['.', '.5', '-12.5'])).toEqual(['.', '0.5', '-12.5'])
      expect(held).toBe('-12.5')
    })

    it('formats what transformInput makes of a text', () => {
      const transformInput = (text: string): string => text.replace('k', '000')
      render(<Screen numeric transformInput={transformInput} />)
      type('12k')
      expect([held, shown()]).toEqual(['12000', '12,000'])
    })

    /** A field whose screen is as late as each `rerender` makes it. */
    const lateField = (value: string): React.ReactElement => (
      <FilledTextInput numeric testID="field" value={value} />
    )

    it('ignores an older number that commits after newer typing', () => {
      render(lateField(''))
      type('123')
      type('1234')
      type('1,2345')
      screen.rerender(lateField('123'))
      expect(shown()).toBe('12,345')
      screen.rerender(lateField('1234'))
      expect(shown()).toBe('12,345')
      screen.rerender(lateField('12345'))
      expect(shown()).toBe('12,345')
      expect(mockCommand).not.toHaveBeenCalled()
    })

    it('takes back a character the screen has no number for yet', () => {
      render(lateField(''))
      type('12')
      type('12x')
      expect(shown()).toBe('12')
      // Nor has the field rendered the 3 yet:
      act(() => {
        type('123')
        type('123x')
      })
      expect(shown()).toBe('123')
    })

    it('goes back to an earlier number once the screen caught up', () => {
      render(lateField(''))
      type('1234')
      type('1,2345')
      screen.rerender(lateField('1234'))
      screen.rerender(lateField('12345'))
      screen.rerender(lateField('1234'))
      expect(shown()).toBe('1,234')
    })
  })

  describe('looks', () => {
    it('hands multiline to the native field', () => {
      render(<Screen multiline />)
      expect(input().props.multiline).toBe(true)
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

    it('sizes its text and label by textsizeRem and scale', () => {
      const fontSizes = (props: FieldProps): number[] => {
        render(<Screen {...props} placeholder="Label" />)
        const out = [input(), screen.getByText('Label')].map(
          instance => styleOf(instance).fontSize
        )
        screen.unmount()
        return out
      }
      const { rem } = getTheme()
      const small = 0.75 * rem(1)
      expect(fontSizes({})).toEqual([rem(1), rem(1)])
      expect(fontSizes({ textsizeRem: 2 })).toEqual([rem(2), 2 * rem(1)])
      expect(fontSizes({ scale: makeMutable(0.75) })).toEqual([small, small])
    })

    it('leaves no room for an icon it does not have', () => {
      render(<Screen />)
      const [iconRoom] = childrenOf(around(input(), 'borderColor'))
      expect(styleOf(iconRoom).width).toBe(0)
    })

    /** The field as it loads on Android, where it picks its own keyboard. */
    const loadAndroidField = (): typeof FilledTextInput => {
      let AndroidField = FilledTextInput
      jest.isolateModules(() => {
        // The field needs the renderer's own React:
        jest.doMock('react', () => React)
        // It reads the platform as it loads:
        const { Platform } = jest.requireActual<typeof import('react-native')>(
          'react-native'
        )
        Platform.OS = 'android'
        AndroidField = jest.requireActual<
          typeof import('../../components/themed/FilledTextInput')
        >('../../components/themed/FilledTextInput').FilledTextInput
      })
      jest.dontMock('react')
      return AndroidField
    }

    it('gives a plain field the visible-password keyboard on Android', () => {
      const AndroidField = loadAndroidField()
      const keyboard = (props: FieldProps): unknown => {
        render(<AndroidField {...props} testID="field" value="" />)
        const { keyboardType } = input().props
        screen.unmount()
        return keyboardType
      }
      expect(keyboard({})).toBe('visible-password')
      expect(keyboard({ keyboardType: 'numeric' })).toBe('numeric')
      expect(keyboard({ secureTextEntry: true })).toBeUndefined()
      render(<Screen />)
      expect(input().props.keyboardType).toBeUndefined()
    })

    // Android drops the keyboard type when it gets `false` here:
    it('leaves `secureTextEntry` unset on a plain field', () => {
      render(<Screen />)
      expect(input().props.secureTextEntry).toBeUndefined()
      screen.unmount()
      render(<Screen secureTextEntry={false} />)
      expect(input().props.secureTextEntry).toBeUndefined()
    })

    /** Shows, hides and shows a password. Returns what each update asked for. */
    const toggleEye = (
      Field: typeof FilledTextInput,
      props: FieldProps
    ): FieldProps[][] => {
      let updates: FieldProps[] | undefined
      const record = (): void => {
        const { keyboardType, secureTextEntry } = input().props
        updates?.push({ keyboardType, secureTextEntry })
      }
      render(
        <React.Profiler
          id="field"
          onRender={() => {
            // There is no screen to read until the first render is done:
            if (updates != null) record()
          }}
        >
          <Field {...props} secureTextEntry testID="field" value="Letter 1" />
        </React.Profiler>
      )
      updates = []
      record()
      const out = [updates]
      for (let i = 0; i < 3; ++i) {
        updates = []
        out.push(updates)
        press('field.eyeIcon')
        expect(shown()).toBe('Letter 1')
        // The keyboard waits for frames, not for the update alone:
        for (const { keyboardType } of updates) {
          expect(keyboardType).toBe(props.keyboardType)
        }
        advance(100)
        expect(shown()).toBe('Letter 1')
      }
      screen.unmount()
      return out
    }

    it('protects a password while it is shown, on Android', () => {
      const [start, show, hide, showAgain] = toggleEye(loadAndroidField(), {})
      for (const updates of [start, hide]) {
        expect(updates.length).toBeGreaterThan(0)
        for (const update of updates) {
          expect(update).toEqual({
            keyboardType: undefined,
            secureTextEntry: true
          })
        }
      }
      // The text shows first, and the keyboard follows:
      for (const updates of [show, showAgain]) {
        expect(updates[0]).toEqual({
          keyboardType: undefined,
          secureTextEntry: false
        })
        expect(updates[updates.length - 1]).toEqual({
          keyboardType: 'visible-password',
          secureTextEntry: false
        })
      }
    })

    it('waits two frames for the keyboard of a shown password, on Android', () => {
      const AndroidField = loadAndroidField()
      render(<AndroidField secureTextEntry testID="field" value="Letter 1" />)
      // Jest's own frames all pass at once:
      let waiting: Array<(time: number) => void> = []
      const request = jest
        .spyOn(global, 'requestAnimationFrame')
        .mockImplementation(callback => waiting.push(callback))
      const nextFrame = (): void => {
        const due = waiting
        waiting = []
        act(() => {
          for (const run of due) run(0)
        })
      }
      try {
        press('field.eyeIcon')
        expect(input().props.keyboardType).toBeUndefined()
        nextFrame()
        expect(input().props.keyboardType).toBeUndefined()
        nextFrame()
        expect(input().props.keyboardType).toBe('visible-password')
      } finally {
        request.mockRestore()
      }
    })

    it('drops the wait when a password hides or leaves within it, on Android', () => {
      const AndroidField = loadAndroidField()
      render(<AndroidField secureTextEntry testID="field" value="Letter 1" />)
      press('field.eyeIcon')
      press('field.eyeIcon')
      advance(100)
      expect(input().props.keyboardType).toBeUndefined()
      expect(input().props.secureTextEntry).toBe(true)

      const cancel = jest.spyOn(global, 'cancelAnimationFrame')
      press('field.eyeIcon')
      cancel.mockClear()
      screen.unmount()
      expect(cancel).toHaveBeenCalled()
      cancel.mockRestore()
    })

    it('keeps the number keyboard of a password, on Android', () => {
      const props: FieldProps = { keyboardType: 'number-pad' }
      for (const { keyboardType } of toggleEye(
        loadAndroidField(),
        props
      ).flat()) {
        expect(keyboardType).toBe('number-pad')
      }
    })

    it('changes no keyboard for a password on an iPhone', () => {
      for (const { keyboardType } of toggleEye(FilledTextInput, {}).flat()) {
        expect(keyboardType).toBeUndefined()
      }
    })
  })

  describe('hidden password', () => {
    const glyphs = (): Instance[] =>
      screen
        .getByTestId('field.eyeIcon')
        .findAll(
          node =>
            typeof node.type === 'string' &&
            node.props.importantForAccessibility != null
        )
    const glyphState = (): unknown[] =>
      glyphs().map(node => [
        styleOf(node).opacity,
        node.props.accessibilityElementsHidden,
        node.props.importantForAccessibility,
        node.findByType('Text' as any).props.accessible
      ])
    const SHOWN = [1, false, 'auto', true]
    const HIDDEN = [0, true, 'no-hide-descendants', false]

    it('keeps its text while the eye shows and hides it', () => {
      render(<Screen secureTextEntry />)
      type('made up')
      for (const secure of [false, true]) {
        press('field.eyeIcon')
        expect(input().props.secureTextEntry).toBe(secure)
        expect([held, shown()]).toEqual(['made up', 'made up'])
      }
      expect(input().props.autoCapitalize).toBe('none')
      expect(mockCommand).not.toHaveBeenCalled()
    })

    it('has the open eye first, and the crossed one over it', () => {
      render(<Screen secureTextEntry />)
      expect(
        glyphs().map(node => node.findByType(EyeIconAnimated).props.off)
      ).toEqual([false, true])
      expect(glyphs().map(node => styleOf(node).position)).toEqual([
        undefined,
        'absolute'
      ])
    })

    it.each([false, true])(
      'cross-fades the eye, with Reduce Motion %s',
      reduced => {
        setReducedMotion(reduced)
        render(<Screen secureTextEntry />)
        expect(glyphState()).toEqual([SHOWN, HIDDEN])
        press('field.eyeIcon')
        const seen = frames(() => glyphs().map(node => styleOf(node).opacity))
        for (const [on, off] of seen) expect(on + off).toBeCloseTo(1)
        expect(new Set(seen.map(([on]) => on)).size).toBeGreaterThan(10)
        expect(glyphState()).toEqual([HIDDEN, SHOWN])
        press('field.eyeIcon')
        advance(400)
        expect(glyphState()).toEqual([SHOWN, HIDDEN])
      }
    )
  })

  describe('message and count', () => {
    const rowView = (): Instance => childrenOf(screen.root)[1]
    /** The row's two slots, in order. */
    const slots = (): Instance[] => childrenOf(rowView())
    const textIn = (slot: Instance): Instance | undefined =>
      slot.findAll(node => (node.type as unknown) === 'Text')[0]
    const row = (): unknown[] =>
      slots().map(slot => textIn(slot)?.props.children)

    it('gives a message two lines, and the count its room', () => {
      render(<Screen error="bad" maxLength={5} />)
      expect(textIn(slots()[0])!.props.numberOfLines).toBe(2)
      expect(styleOf(slots()[0]).flexShrink).toBe(1)
    })

    it('counts the text, in place', () => {
      render(<Screen maxLength={5} text="ab" />)
      expect(row()).toEqual([undefined, '3'])
      type('abc')
      expect(row()).toEqual([undefined, '2'])
      expect(visibility(textIn(slots()[1])!)).toBe(1)
      expect(input().props.maxLength).toBe(5)
    })

    it("counts the field's own text while the screen is late", () => {
      const lateField = (value: string): React.ReactElement => (
        <FilledTextInput maxLength={5} value={value} testID="field" />
      )
      render(lateField(''))
      type('a')
      type('ab')
      type('abc')
      screen.rerender(lateField('a'))
      expect(row()).toEqual([undefined, '2'])
    })

    it('skips the fade out only when the field goes with its message', () => {
      const removed = jest.spyOn(
        LayoutAnimationConfig.prototype,
        'componentWillUnmount'
      )
      render(<Screen error="bad" maxLength={5} />)
      const rowConfig = screen
        .UNSAFE_getAllByType(LayoutAnimationConfig)
        .find(config => config.findAllByProps({ children: 'bad' }).length > 0)
      expect(rowConfig?.props.skipExiting).toBe(true)
      screen.rerender(<Screen error="worse" maxLength={5} />)
      screen.rerender(<Screen />)
      expect(removed).not.toHaveBeenCalled()
      screen.unmount()
      // The row's, and the spinner's slot's:
      expect(removed).toHaveBeenCalledTimes(2)
      removed.mockRestore()
    })

    it.each([false, true])(
      'fades each message in, with Reduce Motion %s',
      reduced => {
        setReducedMotion(reduced)
        render(<Screen maxLength={5} />)
        const colors: unknown[] = []
        const steps: Array<[FieldProps, string]> = [
          [{ valid: 'good' }, 'good'],
          // Only the colour changes:
          [{ error: 'good' }, 'good'],
          [{ error: 'bad' }, 'bad'],
          [{ error: 'worse' }, 'worse']
        ]
        for (const [props, text] of steps) {
          screen.rerender(<Screen maxLength={5} {...props} />)
          expect(row()).toEqual([text, '5'])
          const fade = frames(() => visibility(textIn(slots()[0])!))
          expect(fade[0]).toBe(0)
          expect(new Set(fade).size).toBeGreaterThan(10)
          expect(last(fade)).toBe(1)
          expect(visibility(textIn(slots()[1])!)).toBe(1)
          colors.push(styleOf(textIn(slots()[0])!).color)
        }
        expect(colors[0]).not.toBe(colors[1])
        expect(new Set(colors.slice(1)).size).toBe(1)
        screen.rerender(<Screen maxLength={5} />)
        expect(row()).toEqual([undefined, '5'])
      }
    )

    it('has the message it mounts with at once, and fades it in later', () => {
      render(<Screen error="bad" />)
      expect(visibility(textIn(slots()[0])!)).toBe(1)
      screen.rerender(<Screen />)
      expect(row()).toEqual([undefined, ''])
      screen.rerender(<Screen error="bad" />)
      expect(visibility(textIn(slots()[0])!)).toBe(0)
    })

    it('fades in the message it mounted with when it follows another', () => {
      render(<Screen error="bad" />)
      screen.rerender(<Screen error="worse" />)
      screen.rerender(<Screen error="bad" />)
      expect(row()).toEqual(['bad', ''])
      expect(visibility(textIn(slots()[0])!)).toBe(0)
    })

    it('takes no room without a count, and no touches', () => {
      render(<Screen error="bad" />)
      const rowStyle = (): Record<string, any> => styleOf(rowView())
      expect(rowStyle().marginBottom).toBe(-rowStyle().height)
      expect(rowView().props.pointerEvents).toBe('none')
      screen.rerender(<Screen error="bad" maxLength={5} />)
      expect(rowStyle().marginBottom).toBeUndefined()
    })
  })

  describe('motion', () => {
    const parts = {
      clear: { size: 0, opacity: 0 },
      label: { size: 0, opacity: 0, shift: 0 },
      left: { size: 0, opacity: 0 },
      prefix: { size: 0, opacity: 0 },
      text: { size: 0, opacity: 0 }
    }
    type Part = keyof typeof parts
    const partNames = Object.keys(parts) as Part[]
    type Frame = typeof parts & { others: number[]; slot: unknown }

    const animatedIn = (node: Instance): Instance =>
      node.findAll(
        node =>
          typeof node.type === 'string' && node.props.jestAnimatedStyle != null
      )[0]

    /** With every part a field can have. */
    const full: FieldProps = {
      iconComponent: LeftIcon,
      placeholder: 'Label',
      prefix: '$',
      secureTextEntry: true,
      showSpinner: true,
      suffix: 'USD'
    }
    const frame = (): Frame => {
      const clear = animatedIn(screen.getByTestId('field.clearIcon'))
      const left = around(screen.getByTestId('leftIcon'), 'width')
      const label = screen.getByText('Label')
      const prefix = screen.getByText('$')
      const spinner = screen.UNSAFE_getByType(ActivityIndicator)
      return {
        clear: { size: styleOf(clear).width, opacity: visibility(clear) },
        label: {
          size: styleOf(label).fontSize,
          opacity: visibility(label),
          shift: styleOf(around(label, 'transform')).transform[0].translateY
        },
        left: { size: styleOf(left).width, opacity: visibility(left) },
        prefix: {
          size: styleOf(prefix).transform[1].scale,
          opacity: visibility(prefix)
        },
        text: {
          size: styleOf(around(input(), 'marginTop')).marginTop,
          opacity: visibility(input())
        },
        others: [
          visibility(animatedIn(screen.getByTestId('field.eyeIcon'))),
          visibility(spinner),
          visibility(screen.getByText('USD'))
        ],
        slot: spinnerSlotWidth()
      }
    }
    const steps = (all: Frame[], part: Part): number =>
      all.filter(
        (frame, i) => i > 0 && frame[part].size !== all[i - 1][part].size
      ).length

    /** Where the label is: its font size, and how far it is moved up. */
    interface Place {
      size: number
      shift: number
    }
    /** The label's raised place, as a settled field with a text has it. */
    const raisedPlace = (): Place => {
      render(<Screen {...full} />)
      const inside = frame().label
      screen.unmount()
      render(<Screen {...full} text="500" />)
      const { shift, size } = frame().label
      screen.unmount()
      expect(size).toBeLessThan(inside.size)
      expect(shift).toBeLessThan(inside.shift)
      return { shift, size }
    }
    const expectNoCrossing = (all: Frame[], raised: Place): void => {
      for (const { label } of all) {
        const isRaised =
          label.size === raised.size && label.shift === raised.shift
        if (!isRaised) expect(label.opacity).toBe(0)
      }
    }
    const opacities = (all: Frame[]): number[] =>
      all.map(frame => frame.label.opacity)
    const expectFadeIn = (all: Frame[], raised: Place): void => {
      expectNoCrossing(all, raised)
      expect(all[0].label.opacity).toBe(0)
      expect(last(all).label).toEqual({ opacity: 1, ...raised })
      expect(opacities(all)).toEqual([...opacities(all)].sort((a, b) => a - b))
    }
    const setText = (text: string): void => {
      screen.rerender(<Screen {...full} text={text} />)
    }

    it('moves the icons when a text comes, and fades the label in', () => {
      const raised = raisedPlace()
      render(<Screen {...full} />)
      const empty = frame()
      expect(empty.clear.size).toBe(0)
      expect(empty.left.size).toBeGreaterThan(0)
      setText('set')
      const coming = frames(frame)
      for (const part of partNames) {
        if (part === 'label') continue
        expect(steps(coming, part)).toBeGreaterThan(10)
      }
      for (const { others, text } of coming) {
        expect([text.opacity, ...others]).toEqual([1, 1, 1, 1])
      }
      expectFadeIn(coming, raised)
      expect(new Set(opacities(coming)).size).toBeGreaterThan(10)
      const filled = last(coming)
      expect(filled.clear.size).toBeCloseTo(empty.left.size)
      expect(filled.left.size).toBe(0)

      // Nothing is in the label's way back:
      press('field.clearIcon')
      const going = frames(frame)
      expect(steps(going, 'label')).toBeGreaterThan(10)
      expect(new Set(opacities(going))).toEqual(new Set([1]))
      expect(last(going)).toEqual(empty)
      // Nor when it travels with the focus, to the same place:
      focus()
      const focusing = frames(frame)
      expect(steps(focusing, 'label')).toBeGreaterThan(10)
      expect(new Set(opacities(focusing))).toEqual(new Set([1]))
      expect(last(focusing)).toEqual(filled)
      blur()
      expect(last(frames(frame))).toEqual(empty)
    })

    describe.each([false, true])(
      'a text that arrives, with Reduce Motion %s',
      reduced => {
        let raised: Place
        beforeEach(() => {
          setReducedMotion(reduced)
          raised = raisedPlace()
        })

        it('while the field gains and loses the focus', () => {
          render(<Screen {...full} />)
          setText('set')
          const all = frames(frame, 100)
          focus()
          all.push(...frames(frame, 100))
          blur()
          all.push(...frames(frame))
          expectFadeIn(all, raised)
        })

        it('while the label travels with the focus', () => {
          for (const travel of [focus, blur]) {
            render(<Screen {...full} />)
            if (travel === blur) {
              focus()
              advance(400)
            }
            travel()
            advance(travel === blur ? 270 : 150)
            setText('set')
            expectFadeIn(frames(frame), raised)
            screen.unmount()
          }
        })

        it('and is cleared before the label is back', () => {
          render(<Screen {...full} />)
          const empty = frame()
          setText('set')
          const coming = frames(frame, 100)
          expectNoCrossing(coming, raised)
          setText('')
          const going = frames(frame)
          expect(steps(going, 'label')).toBeGreaterThanOrEqual(1)
          // It leaves from its raised place, and fades on from where it was:
          expect(going[0].label).toEqual(last(coming).label)
          expect(last(going)).toEqual(empty)
          setText('again')
          expectFadeIn(frames(frame), raised)
        })
      }
    )

    it('leaves the raised label alone while a focused field is typed in', () => {
      render(<Screen {...full} />)
      focus()
      advance(400)
      const settled = frame()
      for (const text of ['a', '', 'b']) {
        type(text)
        for (const now of frames(frame, 320)) expect(now).toEqual(settled)
      }
    })

    it('starts with the layout of the text it mounts with', () => {
      const raised = raisedPlace()
      render(<Screen {...full} text="500" />)
      const all = frames(frame, 400)
      for (const now of all) expect(now).toEqual(all[0])
      expect(all[0].clear.size).toBeGreaterThan(0)
      expect(all[0].left.size).toBe(0)
      expect(all[0].label).toEqual({ opacity: 1, ...raised })
    })

    it('looks filled with a typed text that the screen does not have yet', () => {
      render(<Screen {...full} text="abc" />)
      const filled = frame()
      screen.unmount()
      render(<FilledTextInput {...full} testID="field" value="" />)
      focus()
      type('abc')
      blur()
      expect(last(frames(frame))).toEqual(filled)
    })

    it('keeps its focused look for a moment after a blur', () => {
      render(<Screen {...full} />)
      focus()
      advance(400)
      const focused = frame()
      blur()
      for (const now of frames(frame, 96)) expect(now).toEqual(focused)
      expect(steps(frames(frame, 200), 'label')).toBeGreaterThan(5)
    })

    it('mounts disabled in its disabled look', () => {
      const look = (): unknown[] => [
        styleOf(around(input(), 'borderColor')).borderColor,
        styleOf(input()).color
      ]
      render(<Screen {...full} />)
      const [border, text] = look()
      screen.unmount()
      render(<Screen {...full} disabled />)
      const all = frames(look, 400)
      for (const now of all) expect(now).toEqual(all[0])
      expect(all[0][0]).not.toBe(border)
      expect(all[0][1]).not.toBe(text)
    })

    it('fades the label in when the end of the focus is heard after a blur', () => {
      const raised = raisedPlace()
      render(<Screen {...full} />)
      const waiting: Array<() => void> = []
      mockWaiting.current = waiting
      focus()
      advance(400)
      blur()
      mockWaiting.current = undefined
      expect(waiting).toHaveLength(1)
      act(waiting[0])
      advance(600)
      setText('set')
      expectFadeIn(frames(frame), raised)
    })

    it('fades the label in when a blur cut the first focus short', () => {
      const raised = raisedPlace()
      render(<Screen {...full} />)
      focus()
      advance(96)
      blur()
      focus()
      advance(16)
      setText('set')
      expectFadeIn(frames(frame), raised)
    })

    it('has no clear icon without clearIcon', () => {
      render(<Screen {...full} clearIcon={false} text="500" />)
      expect(frame().clear).toEqual({ size: 0, opacity: 0 })
    })

    describe('swapping the clear icon for the spinner', () => {
      const swap = (busy: boolean): void => {
        screen.rerender(
          <Screen
            {...full}
            clearIcon={!busy}
            showSpinner={busy}
            text="made up"
          />
        )
        if (busy) measureSpinner()
      }
      interface Swap {
        clear: { size: number; opacity: number }
        others: number[]
        slot: unknown
        text: number
      }
      const read = (): Swap => {
        const clear = animatedIn(screen.getByTestId('field.clearIcon'))
        return {
          clear: { size: styleOf(clear).width, opacity: visibility(clear) },
          others: [
            visibility(animatedIn(screen.getByTestId('field.eyeIcon'))),
            visibility(screen.getByText('USD'))
          ],
          slot: slotWidth(),
          text: visibility(input())
        }
      }
      /** The slot's width, also when the spinner has left it. */
      const slotWidth = (): unknown =>
        styleOf(
          screen.root.findAll(
            node =>
              typeof node.type === 'string' &&
              styleOf(node).overflow === 'hidden'
          )[0]
        ).width
      const change = (all: Swap[], read: (swap: Swap) => unknown): number =>
        new Set(all.map(read)).size

      it('shrinks and fades the icon while the room opens, and back', () => {
        render(<Screen {...full} showSpinner={false} text="made up" />)
        const before = read()
        expect(before.clear.opacity).toBe(1)
        swap(true)
        const going = frames(read)
        expect(change(going, now => now.clear.size)).toBeGreaterThan(10)
        expect(change(going, now => now.clear.opacity)).toBeGreaterThan(10)
        expect(change(going, now => now.slot)).toBeGreaterThan(10)
        expect(last(going).clear).toEqual({ size: 0, opacity: 0 })
        expect(last(going).slot).toBe(20)
        swap(false)
        const coming = frames(read)
        expect(change(coming, now => now.clear.opacity)).toBeGreaterThan(10)
        expect(last(coming)).toEqual({ ...before, slot: 0 })
        for (const now of [...going, ...coming]) {
          expect([now.text, ...now.others]).toEqual([1, 1, 1])
        }
      })

      it('swaps the same under Reduce Motion', () => {
        const film = (reducedMotion: boolean): Swap[] => {
          setReducedMotion(reducedMotion)
          render(<Screen {...full} showSpinner={false} text="made up" />)
          const all = [true, false].flatMap(busy => {
            swap(busy)
            return frames(read)
          })
          screen.unmount()
          return all
        }
        const reduced = film(true)
        expect(change(reduced, now => now.clear.size)).toBeGreaterThan(10)
        expect(change(reduced, now => now.slot)).toBeGreaterThan(10)
        expect(reduced).toEqual(film(false))
      })
    })

    it('opens and closes the room of the spinner', () => {
      render(<Screen />)
      screen.rerender(<Screen showSpinner />)
      measureSpinner()
      const opening = frames(spinnerSlotWidth)
      expect(opening[0]).toBe(0)
      expect(new Set(opening).size).toBeGreaterThan(10)
      expect(last(opening)).toBe(20)
      const slot = around(
        screen.UNSAFE_getByType(ActivityIndicator),
        'overflow'
      )
      screen.rerender(<Screen />)
      expect(screen.UNSAFE_queryByType(ActivityIndicator)).toBeNull()
      const closing = frames(() => styleOf(slot).width)
      expect(closing[0]).toBe(20)
      expect(new Set(closing).size).toBeGreaterThan(5)
      expect(last(closing)).toBe(0)
    })

    /** Everything that moves the field, each with the frames after it. */
    const film = (): unknown[][] => {
      const read = (): unknown => [
        frame(),
        styleOf(around(screen.getByTestId('leftIcon'), 'borderColor'))
          .borderColor,
        styleOf(input()).color
      ]
      const setProps = (props: ScreenProps): void => {
        screen.rerender(<Screen {...full} {...props} />)
      }
      render(<Screen {...full} />)
      const steps: Array<() => void> = [
        measureSpinner,
        focus,
        blur,
        () => {
          setProps({ text: 'set' })
        },
        focus,
        () => {
          press('field.clearIcon')
        },
        blur,
        () => {
          setProps({ text: 'again' })
        },
        () => {
          press('field.clearIcon')
        },
        () => {
          setProps({ disabled: true })
        }
      ]
      const all = steps.map(step => {
        step()
        return frames(read)
      })
      screen.unmount()
      return all
    }

    it('moves the same under Reduce Motion', () => {
      setReducedMotion(true)
      const reduced = film()
      const moving = reduced.filter(
        all => new Set(all.map(now => JSON.stringify(now))).size > 10
      )
      // All but the first, and the clear icon's press in a focused field:
      expect(moving).toHaveLength(8)
      setReducedMotion(false)
      expect(reduced).toEqual(film())
    })
  })
})
