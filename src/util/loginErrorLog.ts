import {
  asMaybeChallengeError,
  asMaybeNetworkError,
  asMaybeOtpError,
  asMaybePasswordError,
  asMaybeUsernameError
} from 'edge-core-js'

/**
 * Records a login failure that the scene cannot explain, for support logs.
 * The expected errors stay out, since an OTP error carries login tokens.
 */
export function logUnknownLoginError(error: unknown): void {
  const isExpected =
    asMaybeChallengeError?.(error) != null ||
    asMaybeNetworkError(error) != null ||
    asMaybeOtpError(error) != null ||
    asMaybePasswordError(error) != null ||
    asMaybeUsernameError(error) != null
  if (!isExpected) console.warn('Unknown login error:', error)
}
