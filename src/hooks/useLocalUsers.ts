import { EdgeUserInfo } from 'edge-core-js'
import * as React from 'react'

import { TouchState } from '../reducers/TouchReducer'
import { useSelector } from '../types/ReduxTypes'
import { RouteProp } from '../types/routerTypes'
import { getKeychainStatus } from '../util/keychainFile'
import { useImports } from './useImports'
import { useWatch } from './useWatch'

export interface LoginUserInfo extends EdgeUserInfo {
  touchLoginEnabled: boolean
}

interface PinLoginChoice {
  /** The account to show, if there is one. */
  userInfo?: LoginUserInfo

  /** Where to go, if the scene cannot stay on the account in its route. */
  nextRoute?: RouteProp<'passwordLogin'> | RouteProp<'pinLogin'>
}

export function useLocalUsers(): LoginUserInfo[] {
  const { context } = useImports()
  const localUsers = useWatch(context, 'localUsers')
  const touchState = useSelector(state => state.touch)

  return React.useMemo(
    () => arrangeUsers(localUsers).map(info => upgradeUser(info, touchState)),
    [localUsers, touchState]
  )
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
  const status = getKeychainStatus(touch.touchFile, userInfo)
  return {
    ...userInfo,
    touchLoginEnabled:
      keyLoginEnabled &&
      touch.biometryType !== false &&
      typeof status === 'string' &&
      !touch.invalidKeys.includes(status)
  }
}

/**
 * True if the PIN scene can log this account in.
 */
export function hasQuickLogin(userInfo: LoginUserInfo): boolean {
  return userInfo.pinLoginEnabled || userInfo.touchLoginEnabled
}

/**
 * Picks the account for the PIN scene, given the one in the scene's route.
 * An account that lost its last quick login goes to its own password login.
 * A forgotten account hands the scene to the next account with a quick login.
 */
export function choosePinLogin(
  localUsers: LoginUserInfo[],
  loginId: string
): PinLoginChoice {
  const userInfo =
    localUsers.find(user => user.loginId === loginId) ??
    localUsers.find(hasQuickLogin)

  if (userInfo == null || !hasQuickLogin(userInfo)) {
    const params = { username: userInfo?.username ?? '' }
    return { userInfo, nextRoute: { name: 'passwordLogin', params } }
  }
  if (userInfo.loginId === loginId) return { userInfo }

  const params = { loginId: userInfo.loginId }
  return { userInfo, nextRoute: { name: 'pinLogin', params } }
}
