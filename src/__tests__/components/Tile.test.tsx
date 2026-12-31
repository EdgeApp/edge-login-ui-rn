import { afterEach, describe, expect, it, jest } from '@jest/globals'
import { act, fireEvent, render, screen } from '@testing-library/react-native'
import * as React from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated'

import { FadeView } from '../../components/common/FadeView'
import { smallLayout } from '../../components/common/smallMotion'
import { Tile } from '../../components/common/Tile'
import { ChevronRightIcon } from '../../components/icons/ThemedIcons'
import { around, Instance, styleOf } from '../util/readTree'

type TileProps = React.ComponentProps<typeof Tile>

const settle = (): void => {
  act(() => {
    jest.advanceTimersByTime(1000)
  })
}
const hasChevron = (): boolean =>
  screen.UNSAFE_queryByType(ChevronRightIcon) != null
/** The view that keeps the chevron centred, over its room. */
const chevronColumn = (): Instance =>
  screen
    .UNSAFE_getAllByType(View)
    .find(view => view.props.pointerEvents === 'none')!

afterEach(() => {
  jest.restoreAllMocks()
})

describe('Tile', () => {
  it('shows its title, text and chevron through every change', () => {
    const onPress = jest.fn(() => {})
    render(<Tile type="static" title="Title" body="start" />)
    let number = 0
    for (const type of ['touchable', 'static', 'touchable'] as const) {
      for (const disabled of [false, true, undefined]) {
        const body = `text ${++number}`
        const props: TileProps = {
          body,
          disabled,
          onPress,
          title: 'Title',
          type
        }
        screen.rerender(<Tile {...props} />)
        // At once, and once everything has settled:
        for (const wait of [() => {}, settle]) {
          wait()
          expect(screen.getByText('Title')).toBeTruthy()
          expect(screen.getByText(/^text|start/).props.children).toBe(body)
          expect(hasChevron()).toBe(type === 'touchable')
        }

        onPress.mockClear()
        fireEvent.press(screen.getByText('Title'))
        expect(onPress).toHaveBeenCalledTimes(
          disabled === true || type === 'static' ? 0 : 1
        )
      }
    }
  })

  it('fades a new text or colour in, but nothing it opens with', () => {
    const opacity = (): number =>
      styleOf(around(screen.getByText(/^text/), 'opacity')).opacity
    render(<Tile type="touchable" title="Title" body="text" />)
    const fades = screen.UNSAFE_getAllByType(FadeView)
    // The text, the chevron and the chevron's colour:
    expect(fades).toHaveLength(3)
    for (const fade of fades) expect(fade.props.noFadeIn).toBe(true)
    expect(opacity()).toBe(1)

    screen.rerender(<Tile type="touchable" title="Title" body="text two" />)
    expect(opacity()).toBe(0)
    settle()
    expect(opacity()).toBe(1)
    screen.rerender(
      <Tile type="touchable" title="Title" body="text two" disabled />
    )
    expect(opacity()).toBe(0)
    settle()
    expect(opacity()).toBe(1)
  })

  it.each(['static', 'touchable'] as const)(
    'fades in a later chevron, when opened %s',
    type => {
      const chevronFade = (): Instance =>
        chevronColumn().findAllByType(FadeView)[0]
      render(<Tile type={type} title="Title" body="text" />)
      for (let i = 0; i < 2; ++i) {
        screen.rerender(<Tile type="static" title="Title" body="text" />)
        expect(chevronFade().props).toMatchObject({ visible: false })
        screen.rerender(<Tile type="touchable" title="Title" body="text" />)
        expect(chevronFade().props).toMatchObject({
          noFadeIn: false,
          visible: true
        })
        settle()
      }
    }
  )

  // A view without a size of its own would start its first move from nothing:
  it('moves the chevron by itself, in a view that keeps its size', () => {
    const sizes: unknown[] = []
    for (const type of ['static', 'touchable'] as const) {
      render(<Tile type={type} title="Title" body="text" />)
      const column = chevronColumn()
      expect(StyleSheet.flatten(column.props.style)).toMatchObject({
        justifyContent: 'center',
        position: 'absolute'
      })
      // It is the only child, with nothing in between:
      expect(column.props.children.type).toBe(Animated.View)
      const [moving] = column.findAllByType(Animated.View)
      expect(moving.props.layout).toBe(smallLayout)
      expect(moving.findAllByType(ChevronRightIcon)).toHaveLength(
        type === 'touchable' ? 1 : 0
      )
      const { height, width } = StyleSheet.flatten(moving.props.style)
      sizes.push({ height, width })
      screen.unmount()
    }
    expect(sizes[0]).toEqual({
      height: expect.any(Number),
      width: expect.any(Number)
    })
    expect(sizes[1]).toEqual(sizes[0])
  })

  it('moves and resizes as a whole, with its background and divider', () => {
    render(<Tile type="static" title="Title" body="text" />)
    const views = screen.UNSAFE_getAllByType(Animated.View)
    const [tile, container] = views
    const divider = views[views.length - 1]
    expect(
      StyleSheet.flatten(container.props.style).backgroundColor
    ).toBeDefined()
    expect(
      StyleSheet.flatten(divider.props.style).borderBottomWidth
    ).toBeDefined()
    for (const view of [tile, container, divider]) {
      expect(view.props.layout).toBe(smallLayout)
    }
  })

  it('makes room for a chevron at once, and only for a chevron', () => {
    // A plain view with a width and nothing else:
    const rooms = (): Instance[] =>
      screen.UNSAFE_getAllByType(View).filter(view => {
        const style = StyleSheet.flatten(view.props.style) ?? {}
        return Object.keys(style).join() === 'width'
      })
    render(<Tile type="static" title="Title" body="text" />)
    expect(rooms()).toHaveLength(0)
    screen.rerender(<Tile type="touchable" title="Title" body="text" />)
    expect(rooms()).toHaveLength(1)
    const [moving] = chevronColumn().findAllByType(Animated.View)
    const { width } = StyleSheet.flatten(moving.props.style)
    expect(rooms()[0].props.style.width).toBe(width)
  })

  it('skips its fades out only when it goes itself', () => {
    const removed: unknown[] = []
    jest
      .spyOn(LayoutAnimationConfig.prototype, 'componentWillUnmount')
      .mockImplementation(function (this: LayoutAnimationConfig) {
        removed.push(this)
      })
    render(<Tile type="static" title="Title" body="one" />)
    const [outer] = screen.UNSAFE_getAllByType(LayoutAnimationConfig)
    const { instance } = outer
    expect(outer.props.skipExiting).toBe(true)
    expect(outer.findAllByType(FadeView).length).toBe(
      screen.UNSAFE_getAllByType(FadeView).length
    )
    screen.rerender(<Tile type="touchable" title="Title" body="two" />)
    screen.rerender(<Tile type="touchable" title="Title" body="two" disabled />)
    expect(removed).toEqual([])
    screen.unmount()
    expect(removed).toContain(instance)
  })
})
