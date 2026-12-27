import {
  asMaybeNetworkError,
  asMaybePasswordError,
  asMaybeUsernameError
} from 'edge-core-js'
import { sprintf } from 'sprintf-js'

import { lstrings } from '../common/locales/strings'
import { PinErrorInfo } from '../reducers/PinErrorReducer'
import { LoginUserInfo } from './loginUsers'

/** Explains a failed PIN login, with a lockout end time if there is one. */
export function getPinError(
  error: unknown,
  userInfo: LoginUserInfo,
  now: number
): PinErrorInfo {
  const passwordError = asMaybePasswordError(error)
  if (passwordError != null) {
    const { wait = 0 } = passwordError
    return {
      message: lstrings.invalid_pin,
      lockedUntil: wait > 0 ? now + wait * 1000 : 0
    }
  }

  if (asMaybeUsernameError(error) != null) {
    return { message: lstrings.pin_not_enabled, lockedUntil: 0 }
  }

  const networkError = asMaybeNetworkError(error)
  if (networkError != null) {
    // Only suggest a login method this account can use right now:
    const suggestion =
      userInfo.username != null
        ? lstrings.pin_network_error_full_password
        : userInfo.touchLoginEnabled
        ? lstrings.pin_network_error_biometric
        : undefined
    return {
      message:
        suggestion != null
          ? sprintf(lstrings.network_error_generic_1s, suggestion)
          : lstrings.network_error_generic,
      lockedUntil: 0
    }
  }

  return {
    message: error instanceof Error ? error.message : String(error),
    lockedUntil: 0
  }
}

/**
 * A lockout is worth keeping even when its account left the scene, but any
 * other late failure would show up on a scene that never asked for it.
 */
export function shouldKeepPinError(
  info: PinErrorInfo,
  isAbandoned: boolean
): boolean {
  return !isAbandoned || info.lockedUntil > 0
}

/** Whole seconds until a lockout ends, or 0 when there is none. */
export function getWaitSeconds(
  info: PinErrorInfo | undefined,
  now: number
): number {
  if (info == null) return 0
  return Math.max(0, Math.ceil((info.lockedUntil - now) / 1000))
}
