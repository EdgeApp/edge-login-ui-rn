import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest
} from '@jest/globals'
import { act, render, RenderResult } from '@testing-library/react-native'
import * as React from 'react'
import {
  Dimensions,
  Keyboard,
  Platform,
  StyleSheet,
  Text,
  View
} from 'react-native'
import { getAnimatedStyle } from 'react-native-reanimated'

import { EdgeTouchableWithoutFeedback } from '../../components/common/EdgeTouchableWithoutFeedback'
import { EdgeModal } from '../../components/modals/EdgeModal'
import { getTheme } from '../../components/services/ThemeContext'
import { BlurBackground } from '../../components/ui4/BlurBackground'
import { setReducedMotion } from '../util/fakeTextField'

const NAVIGATION_BAR = 24
/** The keyboard's top edge, from the bottom of the screen. */
const KEYBOARD = 324
/** What React Native calls its height, which leaves out the bar. */
const HEIGHT = KEYBOARD - NAVIGATION_BAR
const mockInsets = { top: 40, right: 0, bottom: NAVIGATION_BAR, left: 0 }
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => mockInsets
}))

/** Counts the animations that start. */
const mockTiming = jest.fn()
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual<any>('react-native-reanimated')
  return Object.defineProperty(Object.create(actual), 'withTiming', {
    value: (...args: unknown[]) => {
      mockTiming()
      return actual.withTiming(...args)
    }
  })
})

// The real one looks for a native view:
jest.mock('react-native-gesture-handler', () => ({
  ...jest.requireActual<object>('react-native-gesture-handler'),
  GestureDetector: (props: { children: React.ReactNode }) => props.children
}))

const { rem } = getTheme()
const originalOs = Platform.OS
const bridge: any = {
  on: () => () => {},
  onResult: () => {},
  reject: () => {},
  remove: () => {},
  resolve: () => {}
}

describe('EdgeModal', () => {
  const listeners = new Map<string, (event: any) => void>()
  let rendered: RenderResult
  let renders = 0

  beforeEach(() => {
    listeners.clear()
    jest
      .spyOn(Keyboard, 'addListener')
      .mockImplementation((name: string, listener: any) => {
        listeners.set(name, listener)
        return { remove: () => listeners.delete(name) } as any
      })
  })

  afterEach(() => {
    rendered.unmount()
    setReducedMotion(false)
    Platform.OS = originalOs
    jest.restoreAllMocks()
  })

  interface OpenOptions {
    children?: React.ReactNode
    onCancel?: () => void
    scroll?: boolean
  }
  const open = (os: typeof Platform.OS, opts: OpenOptions = {}): void => {
    const { children = <Text>content</Text>, onCancel, scroll = true } = opts
    Platform.OS = os
    rendered = render(
      <React.Profiler id="modal" onRender={() => ++renders}>
        <EdgeModal bridge={bridge} onCancel={onCancel} scroll={scroll}>
          {children}
        </EdgeModal>
      </React.Profiler>
    )
  }
  /** Sets what React Native says of the keyboard when asked. */
  const setKeyboard = (isOpen: boolean): void => {
    jest.spyOn(Keyboard, 'isVisible').mockReturnValue(isOpen)
    jest
      .spyOn(Keyboard, 'metrics')
      .mockReturnValue(
        isOpen
          ? { screenX: 0, screenY: 0, width: 0, height: HEIGHT }
          : undefined
      )
  }
  /** Moves the keyboard after the sheet renders, but before it listens. */
  const MoveEarly = (props: { isOpen: boolean }): null => {
    React.useLayoutEffect(() => {
      setKeyboard(props.isOpen)
    }, [props.isOpen])
    return null
  }
  /** Lets time pass, a frame at a time. */
  const pass = (ms: number): void => {
    for (let at = 0; at < ms; at += 16) {
      act(() => {
        jest.advanceTimersByTime(16)
      })
    }
  }
  const send = (name: string, ms: number, height = HEIGHT): void => {
    act(() => {
      listeners.get(name)?.({ endCoordinates: { height } })
    })
    pass(ms)
  }
  const sheet = (): any => {
    const view = rendered.UNSAFE_root.findAll(
      node =>
        typeof node.type === 'string' &&
        StyleSheet.flatten(node.props.style)?.alignSelf === 'flex-end'
    )[0]
    return {
      ...StyleSheet.flatten(view.props.style),
      ...getAnimatedStyle(view as any)
    }
  }
  /** How far the content stands above the bottom of the screen. */
  const foot = (): number => sheet().marginBottom + sheet().paddingBottom
  const frames = (): any[] =>
    rendered.UNSAFE_root.findAll(
      node => node.type === View && node.props.pointerEvents === 'box-none'
    )

  it('eases to the keyboard and back on Android, faster on the way down', () => {
    open('android')
    expect(foot()).toBe(NAVIGATION_BAR)

    send('keyboardDidShow', 200)
    expect(foot()).toBeGreaterThan(NAVIGATION_BAR)
    expect(foot()).toBeLessThan(KEYBOARD)
    pass(200)
    expect(foot()).toBe(KEYBOARD)

    send('keyboardDidHide', 100)
    expect(foot()).toBeGreaterThan(NAVIGATION_BAR)
    expect(foot()).toBeLessThan(KEYBOARD)
    pass(140)
    expect(foot()).toBe(NAVIGATION_BAR)
  })

  it('stays above the navigation bar over a floating keyboard, on Android', () => {
    open('android')
    send('keyboardDidShow', 400, -NAVIGATION_BAR)
    expect(foot()).toBe(NAVIGATION_BAR)
  })

  it('eases both ways under Reduce Motion too', () => {
    setReducedMotion(true)
    open('android')
    for (const [name, ms, end] of [
      ['keyboardDidShow', 200, KEYBOARD],
      ['keyboardDidHide', 100, NAVIGATION_BAR]
    ] as const) {
      send(name, ms)
      expect(foot()).toBeGreaterThan(NAVIGATION_BAR)
      expect(foot()).toBeLessThan(KEYBOARD)
      pass(200)
      expect(foot()).toBe(end)
    }
  })

  it('always reaches past the bottom of the screen on Android', () => {
    open('android')
    const { marginBottom } = sheet()
    expect(marginBottom).toBeLessThan(-64)
    send('keyboardDidShow', 150)
    expect(sheet().marginBottom).toBe(marginBottom)
    send('keyboardDidShow', 500)
    expect(sheet().marginBottom).toBe(marginBottom)
  })

  it('starts at the height of a keyboard that is already open, on Android', () => {
    setKeyboard(true)
    open('android')
    expect(foot()).toBe(KEYBOARD)
  })

  it('catches a keyboard that moves before the sheet listens', () => {
    for (const isOpen of [true, false]) {
      setKeyboard(!isOpen)
      open('android', { children: <MoveEarly isOpen={isOpen} /> })
      // At once, without an animation:
      pass(16)
      expect(foot()).toBe(isOpen ? KEYBOARD : NAVIGATION_BAR)
      rendered.unmount()

      setKeyboard(!isOpen)
      open('ios', { children: <MoveEarly isOpen={isOpen} /> })
      expect(sheet().marginBottom).toBe(isOpen ? -rem(1) : -64 - rem(1))
      rendered.unmount()
    }
  })

  // `isVisible` changes only with the "did" events, so looking again does not
  // help, and the sheet can miss the "will" event before it:
  it('puts a missed start of the keyboard right, on iPhone', () => {
    open('ios')
    send('keyboardDidShow', 16)
    expect(sheet().marginBottom).toBe(-rem(1))
    send('keyboardDidHide', 16)
    expect(sheet().marginBottom).toBe(-64 - rem(1))
  })

  it('moves on Android without a render', () => {
    open('android')
    renders = 0
    send('keyboardDidShow', 400)
    send('keyboardDidHide', 400)
    expect(renders).toBe(0)
  })

  it('keeps its padding under content that does not scroll, on Android', () => {
    open('android', { scroll: false })
    expect(foot()).toBe(NAVIGATION_BAR + rem(0.5))
    send('keyboardDidShow', 400)
    expect(foot()).toBe(KEYBOARD + rem(0.5))
  })

  it('stands in a frame like the layer it leaves, on Android', () => {
    const handleCancel = jest.fn()
    open('android', { onCancel: handleCancel })
    expect(frames()).toHaveLength(1)
    expect(StyleSheet.flatten(frames()[0].props.style)).toEqual({
      bottom: 0,
      flexDirection: 'row',
      justifyContent: 'center',
      left: 0,
      position: 'absolute',
      right: 0,
      top: 0
    })
    expect(sheet().marginTop).toBe(mockInsets.top)

    const underlay = rendered.UNSAFE_getByType(EdgeTouchableWithoutFeedback)
    underlay.props.onPress()
    expect(handleCancel).toHaveBeenCalledTimes(1)
  })

  it('keeps one size of blur while the sheet moves, on Android', () => {
    open('android')
    const blur = rendered.UNSAFE_getByType(BlurBackground)
    const { height, top, bottom } = StyleSheet.flatten(blur.parent?.props.style)
    expect(height).toBeGreaterThan(Dimensions.get('window').height)
    expect([top, bottom]).toEqual([0, undefined])
  })

  it('stops listening once it is gone', () => {
    open('android')
    expect([...listeners.keys()]).toEqual([
      'keyboardDidShow',
      'keyboardDidHide'
    ])
    rendered.unmount()
    expect(listeners.size).toBe(0)
  })

  it('has no frame on iPhone, where the layer moves the sheet', () => {
    open('ios')
    expect(frames()).toHaveLength(0)
  })

  it('only drops its gap for the keyboard on iPhone', () => {
    for (const scroll of [true, false]) {
      const padding = scroll ? 0 : rem(0.5)
      const closed = {
        marginTop: 0,
        marginBottom: -64 - rem(1),
        paddingBottom: 64 + rem(1) + padding
      }
      open('ios', { scroll })
      expect(sheet()).toMatchObject(closed)

      mockTiming.mockClear()
      send('keyboardWillShow', 400)
      expect(sheet()).toMatchObject({
        marginTop: 0,
        marginBottom: -rem(1),
        paddingBottom: rem(1) + padding
      })
      send('keyboardWillHide', 400)
      expect(sheet()).toMatchObject(closed)
      // The layer moves the sheet, so nothing here animates:
      expect(mockTiming).not.toHaveBeenCalled()
      rendered.unmount()
    }
  })
})
