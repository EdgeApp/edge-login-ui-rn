import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import * as React from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import Animated, { getAnimatedStyle } from 'react-native-reanimated'

import { SmoothScrollView } from '../../components/common/SmoothScrollView'
import { setReducedMotion } from '../util/fakeTextField'
import { Instance, styleOf } from '../util/readTree'

type ScrollTo = ScrollView['scrollTo']

const VIEW_HEIGHT = 600

/** Lays an element out, which Jest does not do. */
const layOut = (instance: Instance, height: number): void => {
  fireEvent(instance, 'layout', { nativeEvent: { layout: { height } } })
}
const scrollView = (): Instance => screen.UNSAFE_getByType(ScrollView)
const content = (): Instance =>
  screen.UNSAFE_getAllByType(View).find(view => view.props.onLayout != null)!
const containerStyle = (): Record<string, unknown> =>
  StyleSheet.flatten(scrollView().props.contentContainerStyle)

const strutHeight = (): number => {
  const strut = screen.UNSAFE_getByType(Animated.View)
  const host = strut.findAll(node => node.props.jestAnimatedStyle != null)[0]
  return getAnimatedStyle(host as any).height as number
}
const wait = (ms: number): void => {
  act(() => {
    jest.advanceTimersByTime(ms)
  })
}
/** The height the strut has on each frame. */
const heights = (ms: number): number[] => {
  const out = [strutHeight()]
  for (let i = 0; i < ms; i += 16) {
    wait(16)
    out.push(strutHeight())
  }
  return out
}

describe.each([
  ['off', false],
  ['on', true]
])('SmoothScrollView with Reduce Motion %s', (_name, reduced) => {
  beforeEach(() => {
    setReducedMotion(reduced)
    render(
      <SmoothScrollView contentStyle={{ paddingTop: 7 }}>
        <Text>child</Text>
      </SmoothScrollView>
    )
  })

  it('fills the view before and after it is measured', () => {
    expect(containerStyle()).toMatchObject({ flexGrow: 1 })
    // The content is stretched to the height of the view:
    expect(containerStyle().alignItems).toBeUndefined()
    layOut(scrollView(), VIEW_HEIGHT)
    expect(containerStyle().alignItems).toBe('flex-start')
    expect(styleOf(content())).toMatchObject({
      minHeight: VIEW_HEIGHT,
      paddingTop: 7
    })
  })

  it('takes a greater height at once', () => {
    layOut(content(), 700)
    wait(16)
    expect(strutHeight()).toBe(700)
    layOut(content(), 800)
    wait(16)
    expect(strutHeight()).toBe(800)
  })

  it('gives up height smoothly, without passing its end', () => {
    layOut(content(), 800)
    wait(16)
    layOut(content(), 700)
    const seen = heights(400)
    expect(seen[0]).toBe(800)
    expect(seen[seen.length - 1]).toBe(700)
    expect(seen.filter(h => h > 700 && h < 800).length).toBeGreaterThan(10)
    for (let i = 1; i < seen.length; i++) {
      expect(seen[i]).toBeLessThanOrEqual(seen[i - 1])
      expect(seen[i - 1] - seen[i]).toBeLessThan(20)
    }
  })

  it('grows again in the middle of that', () => {
    layOut(content(), 800)
    wait(16)
    layOut(content(), 700)
    wait(150)
    layOut(content(), 900)
    wait(400)
    expect(strutHeight()).toBe(900)
  })
})

describe('SmoothScrollView told to scroll to its end', () => {
  const show = (scrollToEnd: boolean): React.ReactElement => (
    <SmoothScrollView scrollToEnd={scrollToEnd}>
      <Text>child</Text>
    </SmoothScrollView>
  )
  /** Gives the content a height, and watches where the view is sent. */
  const watch = (height: number): jest.SpiedFunction<ScrollTo> => {
    jest
      .spyOn(content().instance, 'measure')
      .mockImplementation((done: any) => done(0, 0, 400, height, 0, 0))
    // React Native's fake shares this between its scroll views:
    return jest.spyOn(scrollView().instance, 'scrollTo').mockClear()
  }

  it('goes as far as it can scroll, once each time', () => {
    render(show(false))
    layOut(scrollView(), VIEW_HEIGHT)
    const scrollTo = watch(680)
    expect(scrollTo).not.toHaveBeenCalled()

    screen.rerender(show(true))
    // Any further, and Android would be there in a frame or two:
    expect(scrollTo.mock.calls).toEqual([[{ y: 80 }]])

    // Neither a render nor another height moves what the user scrolled:
    screen.rerender(show(true))
    layOut(scrollView(), VIEW_HEIGHT - 100)
    screen.rerender(show(false))
    expect(scrollTo).toHaveBeenCalledTimes(1)

    screen.rerender(show(true))
    expect(scrollTo.mock.calls[1]).toEqual([{ y: 180 }])
  })

  it('does nothing when told before it is measured', () => {
    render(show(false))
    const scrollTo = watch(680)
    screen.rerender(show(true))
    layOut(scrollView(), VIEW_HEIGHT)
    expect(scrollTo).not.toHaveBeenCalled()
  })
})
