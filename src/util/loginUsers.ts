import { EdgeUserInfo } from 'edge-core-js'
import { sprintf } from 'sprintf-js'

import { lstrings } from '../common/locales/strings'
import { TouchState } from '../reducers/TouchReducer'
import { getKeychainStatus } from './keychainFile'

export type LoginFlavor = 'password' | 'pin'

export interface LoginUserInfo extends EdgeUserInfo {
  touchLoginEnabled: boolean
}

/**
 * Given a list of users from the core,
 * organize the 3 most recent users,
 * followed by the rest in alphabetical order.
 */
export function arrangeUsers(localUsers: EdgeUserInfo[]): EdgeUserInfo[] {
  // Sort the users according to their last login date:
  const sortedUsers = localUsers.sort((a, b) => {
    const { lastLogin: aDate = new Date(0) } = a
    const { lastLogin: bDate = new Date(0) } = b
    return bDate.valueOf() - aDate.valueOf()
  })

  // Get the most recent 3 users that were logged in:
  const recentUsers = sortedUsers.slice(0, 3)

  // Sort everything after the last 3 entries alphabetically:
  const oldUsers = sortedUsers.slice(3).sort((a, b) => {
    const stringA = a.username?.toLowerCase() ?? ''
    const stringB = b.username?.toLowerCase() ?? ''
    if (stringA < stringB) return -1
    if (stringA > stringB) return 1
    return 0
  })

  return [...recentUsers, ...oldUsers]
}

export function upgradeUser(
  userInfo: EdgeUserInfo,
  touch: TouchState
): LoginUserInfo {
  const { keyLoginEnabled } = userInfo
  return {
    ...userInfo,
    touchLoginEnabled:
      keyLoginEnabled &&
      touch.biometryType !== false &&
      typeof getKeychainStatus(touch.touchFile, userInfo) === 'string'
  }
}

/** PIN and biometric are one login flavor, so either one enables the pill. */
export function hasPinOrBiometric(user: LoginUserInfo | undefined): boolean {
  return user != null && (user.pinLoginEnabled || user.touchLoginEnabled)
}

/** Resolves a saved account by loginId, falling back to an exact username. */
export function findUser(
  localUsers: LoginUserInfo[],
  loginId: string | undefined,
  username: string
): LoginUserInfo | undefined {
  if (loginId != null) {
    const byId = localUsers.find(user => user.loginId === loginId)
    if (byId != null) return byId
  }
  if (username !== '') {
    return localUsers.find(user => user.username === username)
  }
  return undefined
}

/**
 * Picks the account behind the PIN flavor. An empty username field names no
 * account, which leaves the most recently used one that supports the flavor.
 */
export function pickPinUser(
  localUsers: LoginUserInfo[],
  activeUser: LoginUserInfo | undefined,
  activeUsername: string
): LoginUserInfo | undefined {
  if (activeUser != null) return activeUser
  return activeUsername === '' ? localUsers.find(hasPinOrBiometric) : undefined
}

/**
 * True if the login scene is showing this account. Typing a saved username
 * selects that account without a loginId.
 */
export function isSelectedUser(
  user: LoginUserInfo,
  activeLoginId: string | undefined,
  activeUsername: string
): boolean {
  return activeLoginId != null
    ? activeLoginId === user.loginId
    : activeUsername !== '' && activeUsername === user.username
}

/** Picks the flavor once the user selects an account from the list. */
export function pickSelectedFlavor(
  user: LoginUserInfo,
  flavor: LoginFlavor
): LoginFlavor {
  if (!hasPinOrBiometric(user)) return 'password'
  // An account without a username cannot use the password flavor:
  return user.username == null ? 'pin' : flavor
}

/** Picks the account the login scene opens on. */
export function findSeedUser(
  localUsers: LoginUserInfo[],
  params: { loginId?: string; username?: string; passwordOnly?: boolean }
): LoginUserInfo | undefined {
  const { loginId, username = '', passwordOnly = false } = params
  const user = findUser(localUsers, loginId, username)
  if (user != null) return user

  // A username in the route pins the account even when it is not saved locally
  // (an OTP retry re-enters a typed username), and a password-only route
  // without one asks for a blank field:
  if (username !== '' || passwordOnly) return undefined

  // The route names no saved account, so use the most recent one:
  return localUsers[0]
}

/** Picks the flavor the login scene opens on. */
export function getSeedFlavor(
  seedUser: LoginUserInfo | undefined,
  params: { passwordOnly?: boolean }
): LoginFlavor {
  const { passwordOnly = false } = params
  return !passwordOnly && hasPinOrBiometric(seedUser) ? 'pin' : 'password'
}

/**
 * Picks an account and flavor once the selected account has left the device.
 */
export function pickRemainingUser(
  remainingUsers: LoginUserInfo[],
  flavor: LoginFlavor
): { user: LoginUserInfo | undefined; flavor: LoginFlavor } {
  const user =
    (flavor === 'pin' ? remainingUsers.find(hasPinOrBiometric) : undefined) ??
    remainingUsers[0]

  // An account without a username cannot use the password flavor:
  const wantsPin = flavor === 'pin' || (user != null && user.username == null)
  return {
    user,
    flavor: wantsPin && hasPinOrBiometric(user) ? 'pin' : 'password'
  }
}

export function getDisplayUsername(userInfo?: EdgeUserInfo): string {
  return (
    userInfo?.username ??
    sprintf(lstrings.guest_account_id_1s, userInfo?.loginId.slice(-3) ?? '')
  )
}
