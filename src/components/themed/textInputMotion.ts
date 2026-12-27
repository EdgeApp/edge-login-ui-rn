/**
 * IMPORTANT: Changes in this file MUST be synced between edge-react-gui and
 * edge-login-ui-rn! The two differ only in the "disable animations" setting,
 * which the login UI does not have.
 */

import { ReduceMotion, WithTimingConfig } from 'react-native-reanimated'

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
