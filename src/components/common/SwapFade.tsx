import * as React from 'react'
import { View } from 'react-native'
import { LayoutAnimationConfig } from 'react-native-reanimated'

import { FadeView } from './FadeView'

interface Props {
  /** What shows now. It gives this its height. */
  children: React.ReactNode

  /** Says which content this is. A new key fades the new content in. */
  swapKey: string
}

/**
 * Cross-fades its content in place when its key changes. What it mounts with
 * is there at once, and when it is removed itself, its content goes with it.
 */
export const SwapFade: React.FC<Props> = (props: Props) => {
  const { children, swapKey } = props

  // Cleared at the first change, so the first content fades in if it returns:
  const [mountedKey, setMountedKey] = React.useState<string | undefined>(
    swapKey
  )
  if (mountedKey != null && swapKey !== mountedKey) setMountedKey(undefined)

  return (
    <LayoutAnimationConfig skipExiting>
      {/* Android would flatten this view away, and the config needs it: */}
      <View collapsable={false}>
        <FadeView key={swapKey} noFadeIn={swapKey === mountedKey} visible>
          {children}
        </FadeView>
      </View>
    </LayoutAnimationConfig>
  )
}
