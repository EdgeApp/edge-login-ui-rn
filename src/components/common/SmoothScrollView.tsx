import * as React from 'react'
import {
  LayoutChangeEvent,
  ScrollView,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle
} from 'react-native'
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming
} from 'react-native-reanimated'

import { useHandler } from '../../hooks/useHandler'
import { DEFAULT_ANIMATION_DURATION_MS } from './EdgeAnim'

interface Props {
  children: React.ReactNode

  /**
   * How the children are laid out, in a column at least the view's height.
   * Space above or below them has to be padding. A margin would come on top of
   * that height, and `scrollToEnd` would stop short by it.
   */
  contentStyle?: StyleProp<ViewStyle>

  /**
   * When this becomes true, the view scrolls to its end. Before the view is
   * measured this does nothing, so neither does a value that starts out true.
   */
  scrollToEnd?: boolean
}

/**
 * A scroll view for content whose parts move with `smallLayout`. When such
 * content gets shorter, a plain scroll view that is scrolled down pulls all of
 * it back in one frame. Here a strut beside the content keeps the old height,
 * and gives it up at the pace of `smallLayout`, so the pull is as smooth.
 */
export const SmoothScrollView: React.FC<Props> = (props: Props) => {
  const { children, contentStyle, scrollToEnd = false } = props

  const scrollRef = React.useRef<ScrollView>(null)
  const contentRef = React.useRef<View>(null)
  const [viewHeight, setViewHeight] = React.useState<number | undefined>()
  const strutHeight = useSharedValue(0)

  const handleViewLayout = useHandler((event: LayoutChangeEvent) => {
    setViewHeight(event.nativeEvent.layout.height)
  })

  const handleContentLayout = useHandler((event: LayoutChangeEvent) => {
    const { height } = event.nativeEvent.layout
    strutHeight.value =
      height >= strutHeight.value
        ? height
        : withTiming(height, {
            duration: DEFAULT_ANIMATION_DURATION_MS,
            reduceMotion: ReduceMotion.Never
          })
  })

  // Android's own `scrollToEnd` aims for the height of the content, which is
  // further than it can scroll. A short way is then over in a frame or two,
  // so aim for the real end. `onLayout` would come too late for that.
  const handleScrollToEnd = useHandler(() => {
    if (viewHeight == null) return
    contentRef.current?.measure((_x, _y, _width, height) => {
      scrollRef.current?.scrollTo({ y: height - viewHeight })
    })
  })

  React.useEffect(() => {
    if (scrollToEnd) handleScrollToEnd()
  }, [handleScrollToEnd, scrollToEnd])

  const strutStyle = useAnimatedStyle(() => ({ height: strutHeight.value }))

  return (
    <ScrollView
      ref={scrollRef}
      contentContainerStyle={[
        styles.container,
        // Until the view is measured, stretching gives the same layout:
        viewHeight == null ? null : styles.measured
      ]}
      onLayout={handleViewLayout}
    >
      <View
        ref={contentRef}
        style={[styles.content, { minHeight: viewHeight }, contentStyle]}
        onLayout={handleContentLayout}
      >
        {children}
      </View>
      <Animated.View style={strutStyle} />
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    flexGrow: 1
  },
  content: {
    flex: 1
  },
  measured: {
    alignItems: 'flex-start'
  }
})
