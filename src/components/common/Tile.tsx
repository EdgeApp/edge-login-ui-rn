import * as React from 'react'
import { View } from 'react-native'
import { cacheStyles } from 'react-native-patina'
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated'

import { ChevronRightIcon } from '../icons/ThemedIcons'
import { Theme, useTheme } from '../services/ThemeContext'
import { EdgeText } from '../themed/EdgeText'
import { EdgeTouchableWithoutFeedback } from './EdgeTouchableWithoutFeedback'
import { FadeView } from './FadeView'
import { smallLayout } from './smallMotion'
import { SwapFade } from './SwapFade'

interface Props {
  body: string
  onPress?: () => void | Promise<void>
  title: string
  type: 'static' | 'touchable'
  contentPadding?: boolean
  disabled?: boolean
}

/**
 * A title with a text below it. When the text, its colour or the chevron
 * change, they fade, and the tile and what moves with it take their new places
 * smoothly. What is below a tile needs `smallLayout` to follow it.
 */
export const Tile = React.memo((props: Props) => {
  const {
    body,
    title,
    contentPadding = true,
    type,
    onPress,
    disabled = false
  } = props
  const theme = useTheme()
  const styles = getStyles(theme)

  // A chevron that is there from the start does not fade in:
  const hasChevron = type === 'touchable'
  const [isChevronSettled, setIsChevronSettled] = React.useState(hasChevron)
  if (isChevronSettled && !hasChevron) setIsChevronSettled(false)

  return (
    <LayoutAnimationConfig skipExiting>
      <EdgeTouchableWithoutFeedback
        onPress={onPress}
        disabled={!hasChevron || disabled}
      >
        <Animated.View layout={smallLayout}>
          <Animated.View layout={smallLayout} style={styles.container}>
            <View
              style={[
                styles.content,
                contentPadding ? styles.contentPadding : null
              ]}
            >
              <EdgeText style={styles.textHeader}>{title}</EdgeText>
              <SwapFade swapKey={`${String(disabled)}:${body}`}>
                <EdgeText
                  style={disabled ? styles.textBodyDisabled : styles.textBody}
                  numberOfLines={3}
                  ellipsizeMode="tail"
                >
                  {body}
                </EdgeText>
              </SwapFade>
            </View>
            {/* The chevron's room. It opens at once, so only change the type
                while the text is one short line, which this does not move. A
                longer text could wrap again in one frame: */}
            {hasChevron ? <View style={styles.chevronRoom} /> : null}
            {/* The chevron itself, which stays centred as the tile grows: */}
            <View pointerEvents="none" style={styles.chevronColumn}>
              <Animated.View layout={smallLayout} style={styles.chevron}>
                <FadeView noFadeIn={isChevronSettled} visible={hasChevron}>
                  <SwapFade swapKey={String(disabled)}>
                    <ChevronRightIcon
                      color={
                        disabled ? theme.iconDeactivated : theme.iconTappable
                      }
                      size={theme.rem(1)}
                    />
                  </SwapFade>
                </FadeView>
              </Animated.View>
            </View>
          </Animated.View>
          <Animated.View layout={smallLayout} style={styles.divider} />
        </Animated.View>
      </EdgeTouchableWithoutFeedback>
    </LayoutAnimationConfig>
  )
})

const getStyles = cacheStyles((theme: Theme) => ({
  container: {
    backgroundColor: theme.tileBackground,
    paddingHorizontal: theme.rem(1),
    marginTop: theme.rem(1),
    paddingBottom: theme.rem(1),
    flexDirection: 'row',
    alignItems: 'center'
  },
  content: {
    flex: 1
  },
  contentPadding: {
    paddingLeft: theme.rem(0.25)
  },
  // Lies over the chevron's room, inside the container's padding:
  chevronColumn: {
    bottom: 0,
    justifyContent: 'center',
    paddingBottom: theme.rem(1),
    paddingRight: theme.rem(1),
    position: 'absolute',
    right: 0,
    top: 0
  },
  // Has a size of its own, since it is empty without the chevron:
  chevron: {
    height: theme.rem(1),
    width: theme.rem(1)
  },
  chevronRoom: {
    width: theme.rem(1)
  },
  textHeader: {
    color: theme.secondaryText,
    fontSize: theme.rem(0.75),
    paddingBottom: theme.rem(0.25),
    paddingRight: theme.rem(1)
  },
  textBody: {
    color: theme.primaryText,
    fontSize: theme.rem(1)
  },
  divider: {
    height: theme.thinLineWidth,
    marginLeft: theme.rem(1),
    borderBottomWidth: theme.thinLineWidth,
    borderBottomColor: theme.lineDivider
  },
  textBodyDisabled: {
    color: theme.deactivatedText,
    fontSize: theme.rem(1)
  }
}))
