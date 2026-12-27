import { LoginUserInfo } from '../src/util/loginUsers'

/** Makes a saved account with a password and PIN, but no biometric login. */
export function makeUser(
  loginId: string,
  opts: Partial<LoginUserInfo> = {}
): LoginUserInfo {
  return {
    keyLoginEnabled: true,
    loginId,
    pinLoginEnabled: true,
    touchLoginEnabled: false,
    username: `user-${loginId}`,
    voucherId: undefined,
    ...opts
  }
}
