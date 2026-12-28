/**
 * IMPORTANT: Changes in this file MUST be synced between edge-react-gui and
 * edge-login-ui-rn! The two differ only in the "disable animations" setting,
 * which the login UI does not have.
 */

import {
  ReduceMotion,
  withDelay,
  withTiming,
  WithTimingConfig
} from 'react-native-reanimated'

import { DEFAULT_ANIMATION_DURATION_MS } from '../common/EdgeAnim'

/**
 * How the text fields' parts move and fade. The motion is small, so it plays
 * under the system's Reduce Motion too.
 */
export function getTextInputTiming(): WithTimingConfig {
  return {
    duration: DEFAULT_ANIMATION_DURATION_MS,
    reduceMotion: ReduceMotion.Never
  }
}

/**
 * Takes a field's focus animation back to 0. The field keeps its focused look
 * for the length of the delay. Then all of it goes back together.
 */
export function withFocusLoss(): number {
  const timing = getTextInputTiming()
  return withDelay(
    0.4 * DEFAULT_ANIMATION_DURATION_MS,
    withTiming(0, timing),
    // Without this, the delay follows the system's Reduce Motion:
    timing.reduceMotion
  )
}
