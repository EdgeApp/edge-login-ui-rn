import {
  asMaybeNetworkError,
  asMaybePasswordError,
  asMaybeUsernameError
} from 'edge-core-js'
import { sprintf } from 'sprintf-js'

import { lstrings } from '../common/locales/strings'
import { formatNumber } from '../locales/intl'

export interface PasswordErrorInfo {
  /** The input that shows the message. */
  readonly field: 'username' | 'password'
  readonly message: string
  /** True if the same username and password could still work. */
  readonly canRetry: boolean
}

/** Explains a failed password login. */
export function getPasswordError(error: unknown): PasswordErrorInfo {
  if (asMaybeUsernameError(error) != null) {
    return {
      field: 'username',
      message: lstrings.invalid_account,
      canRetry: false
    }
  }

  const passwordError = asMaybePasswordError(error)
  if (passwordError != null) {
    const { wait = 0 } = passwordError
    if (wait < 0.1) {
      return {
        field: 'password',
        message: lstrings.invalid_credentials,
        canRetry: false
      }
    }
    return {
      field: 'password',
      message: sprintf(
        lstrings.password_wait_1s,
        formatNumber(wait, { maxDecimals: 1 })
      ),
      canRetry: true
    }
  }

  if (asMaybeNetworkError(error) != null) {
    return {
      field: 'password',
      message: lstrings.network_error_generic,
      canRetry: true
    }
  }

  return {
    field: 'password',
    message: error instanceof Error ? error.message : String(error),
    canRetry: true
  }
}

/** The keyboard's Done key and the login button share this check. */
export function canSubmitPassword(
  username: string,
  password: string,
  error: PasswordErrorInfo | undefined
): boolean {
  return username !== '' && password !== '' && (error == null || error.canRetry)
}
