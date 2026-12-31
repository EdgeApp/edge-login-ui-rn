import { LinearTransition, ReduceMotion } from 'react-native-reanimated'

import {
  Anim,
  DEFAULT_ANIMATION_DURATION_MS,
  EXIT_ANIMATION_DURATION_MS
} from './EdgeAnim'

/**
 * How things change in place on a scene that is already showing. The motion is
 * small, so it plays under the system's Reduce Motion too.
 */

export const smallFadeIn: Anim = {
  type: 'fadeIn',
  duration: DEFAULT_ANIMATION_DURATION_MS,
  reduceMotion: ReduceMotion.Never
}

export const smallFadeOut: Anim = {
  type: 'fadeOut',
  duration: EXIT_ANIMATION_DURATION_MS,
  reduceMotion: ReduceMotion.Never
}

/**
 * Moves and resizes a plain `Animated.View` with the layout around it. Do not
 * put it on an `AnimatedWidthSlot`, or on a view whose own size or place
 * follows the slot's. That changes every frame, and would start this again
 * each time.
 */
export const smallLayout = LinearTransition.duration(
  DEFAULT_ANIMATION_DURATION_MS
).reduceMotion(ReduceMotion.Never)
