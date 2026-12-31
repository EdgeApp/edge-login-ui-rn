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
import { Keyboard, Platform, StyleSheet, Text, View } from 'react-native'
import { getAnimatedStyle } from 'react-native-reanimated'

import { EdgeTouchableWithoutFeedback } from '../../components/common/EdgeTouchableWithoutFeedback'
import { EdgeModal } from '../../components/modals/EdgeModal'

// The system's Reduce Motion setting, which Reanimated reads once as it loads:
const { ReducedMotionManager } = jest.requireActual<{
  ReducedMotionManager: { setEnabled: (enabled: boolean) => void }
}>('react-native-reanimated/lib/module/ReducedMotion')

const NAVIGATION_BAR = 24
const KEYBOARD = 300
const mockInsets = { top: 40, right: 0, bottom: NAVIGATION_BAR, left: 0 }
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => mockInsets
}))

// The real one looks for a native view:
jest.mock('react-native-gesture-handler', () => ({
  ...jest.requireActual<object>('react-native-gesture-handler'),
  GestureDetector: (props: { children: React.ReactNode }) => props.children
}))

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
    ReducedMotionManager.setEnabled(false)
    Platform.OS = originalOs
    jest.restoreAllMocks()
  })

  const open = (os: typeof Platform.OS, onCancel?: () => void): void => {
    Platform.OS = os
    rendered = render(
      <EdgeModal bridge={bridge} onCancel={onCancel} scroll>
        <Text>content</Text>
      </EdgeModal>
    )
  }
  /** Lets time pass, a frame at a time. */
  const pass = (ms: number): void => {
    for (let at = 0; at < ms; at += 16) {
      act(() => {
        jest.advanceTimersByTime(16)
      })
    }
  }
  const send = (name: string, ms: number): void => {
    act(() => {
      listeners.get(name)?.({ endCoordinates: { height: KEYBOARD } })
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

  it('eases both ways under Reduce Motion too', () => {
    ReducedMotionManager.setEnabled(true)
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
    jest.spyOn(Keyboard, 'isVisible').mockReturnValue(true)
    jest.spyOn(Keyboard, 'metrics').mockReturnValue({
      screenX: 0,
      screenY: 0,
      width: 0,
      height: KEYBOARD
    })
    open('android')
    expect(foot()).toBe(KEYBOARD)
  })

  it('stands in a frame like the layer it leaves, on Android', () => {
    const handleCancel = jest.fn()
    open('android', handleCancel)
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

  it('stops listening once it is gone', () => {
    open('android')
    expect(listeners.size).toBe(2)
    rendered.unmount()
    expect(listeners.size).toBe(0)
  })

  it('has no frame on iPhone, where the layer moves the sheet', () => {
    open('ios')
    expect(frames()).toHaveLength(0)
  })
})
