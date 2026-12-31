import { afterEach, describe, expect, it, jest } from '@jest/globals'
import { act, render, screen } from '@testing-library/react-native'
import * as React from 'react'
import { Text } from 'react-native'
import Animated, {
  LayoutAnimationConfig,
  ReduceMotion
} from 'react-native-reanimated'

import {
  smallFadeIn,
  smallFadeOut,
  smallLayout
} from '../../components/common/smallMotion'
import { SwapFade } from '../../components/common/SwapFade'
import { around, styleOf } from '../util/readTree'

interface SwapProps {
  text: string
}

const Swap: React.FC<SwapProps> = (props: SwapProps) => (
  <SwapFade swapKey={props.text}>
    <Text>{props.text}</Text>
  </SwapFade>
)

const opacityOf = (text: string): number =>
  styleOf(around(screen.getByText(text), 'opacity')).opacity
/** The opacity of a text on each frame. */
const film = (text: string, ms: number): number[] => {
  const out = [opacityOf(text)]
  for (let i = 0; i < ms; i += 16) {
    act(() => {
      jest.advanceTimersByTime(16)
    })
    out.push(opacityOf(text))
  }
  return out
}

afterEach(() => {
  jest.restoreAllMocks()
})

describe('SwapFade', () => {
  it('shows its first content at once', () => {
    render(<Swap text="one" />)
    expect(new Set(film('one', 400))).toEqual(new Set([1]))
  })

  it('fades each new content in, also one that was there before', () => {
    render(<Swap text="one" />)
    let last = 'one'
    for (const text of ['two', 'one', 'three']) {
      screen.rerender(<Swap text={text} />)
      expect(screen.queryByText(last)).toBeNull()
      const frames = film(text, 400)
      expect(frames[0]).toBe(0)
      expect(frames).toEqual([...frames].sort((a, b) => a - b))
      expect(new Set(frames).size).toBeGreaterThan(10)
      expect(frames[frames.length - 1]).toBe(1)
      last = text
    }
  })

  it('shows the last content after changes midway', () => {
    render(<Swap text="one" />)
    screen.rerender(<Swap text="two" />)
    film('two', 64)
    screen.rerender(<Swap text="three" />)
    expect(screen.queryByText('two')).toBeNull()
    expect(film('three', 400).pop()).toBe(1)
  })

  it('does not fade when its content changes under the same key', () => {
    render(
      <SwapFade swapKey="same">
        <Text>one</Text>
      </SwapFade>
    )
    screen.rerender(
      <SwapFade swapKey="same">
        <Text>two</Text>
      </SwapFade>
    )
    expect(new Set(film('two', 100))).toEqual(new Set([1]))
  })

  // Reanimated skips the exit of everything inside a `LayoutAnimationConfig`
  // that is removed itself:
  it('skips the fade out only when it goes with its content', () => {
    const removed = jest.spyOn(
      LayoutAnimationConfig.prototype,
      'componentWillUnmount'
    )
    render(<Swap text="one" />)
    const config = screen.UNSAFE_getByType(LayoutAnimationConfig)
    expect(config.props.skipExiting).toBe(true)
    const fading = config
      .findAllByType(Animated.View)
      .filter(view => view.props.exiting != null)
    expect(fading).toHaveLength(1)
    expect(fading[0].props.exiting).toMatchObject({
      durationV: 200,
      reduceMotionV: ReduceMotion.Never
    })

    screen.rerender(<Swap text="two" />)
    expect(removed).not.toHaveBeenCalled()
    screen.unmount()
    expect(removed).toHaveBeenCalledTimes(1)
  })
})

describe('smallMotion', () => {
  it('plays under Reduce Motion, and leaves faster than it enters', () => {
    expect(smallFadeIn.reduceMotion).toBe(ReduceMotion.Never)
    expect(smallFadeOut.reduceMotion).toBe(ReduceMotion.Never)
    expect(smallLayout).toMatchObject({
      durationV: 300,
      reduceMotionV: ReduceMotion.Never
    })
    expect(smallFadeOut.duration).toBeLessThan(smallFadeIn.duration!)
  })
})
