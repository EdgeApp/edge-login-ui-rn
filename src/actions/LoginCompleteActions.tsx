import { EdgeAccount } from 'edge-core-js'
import * as React from 'react'

import { lstrings } from '../common/locales/strings'
import { ButtonsModal } from '../components/modals/ButtonsModal'
import { Airship, showError } from '../components/services/AirshipInstance'
import {
  getSupportedBiometryType,
  isTouchEnabled,
  refreshTouchId
} from '../keychain'
import { Dispatch, GetState, Imports } from '../types/ReduxTypes'
import { hasSecurityAlerts } from '../util/hasSecurityAlerts'
import { showNotificationPermissionReminder } from '../util/notificationPermissionReminder'
import { showOtpReminder } from '../util/otpReminder'

/**
 * The user has just logged in, so figure out what do to next.
 * The final steps take time, so `isAbandoned` tells them if the user left.
 */
export const completeLogin = (
  account: EdgeAccount,
  isAbandoned?: () => boolean
) => async (dispatch: Dispatch, getState: GetState, imports: Imports) => {
  // Problem logins:
  const { skipOtpReminder = false, skipSecurityAlerts = false } = imports
  if (!skipSecurityAlerts && hasSecurityAlerts(account)) {
    dispatch({
      type: 'NAVIGATE',
      data: { name: 'securityAlert', params: { account } }
    })
    return
  }

  // Recovery logins:
  if (account.recoveryLogin) {
    await Airship.show<'ok' | undefined>(bridge => (
      <ButtonsModal
        bridge={bridge}
        message={lstrings.recovery_successful}
        buttons={{ ok: { label: lstrings.ok } }}
      />
    ))
    dispatch({
      type: 'NAVIGATE',
      data: { name: 'resecurePassword', params: { account } }
    })
    return
  }

  // Normal logins:
  if (!skipOtpReminder) {
    await showOtpReminder(account)
  }
  await dispatch(submitLogin(account, isAbandoned))
}

/**
 * Finishes the login of an account that was just created. The account exists by
 * now, so a failure sends the user to log into it.
 */
export const completeNewLogin = (account: EdgeAccount) => async (
  dispatch: Dispatch
): Promise<void> => {
  const { rootLoginId } = account
  try {
    await dispatch(completeLogin(account))
  } catch (error: unknown) {
    showError(error)
    dispatch({
      type: 'NAVIGATE',
      data: { name: 'login', params: { loginId: rootLoginId } }
    })
  }
}

/**
 * Everything is done, and we can pass the account to the outside world,
 * unless the user has left in the meantime.
 */
export const submitLogin = (
  account: EdgeAccount,
  isAbandoned: () => boolean = () => false
) => async (dispatch: Dispatch, getState: GetState, imports: Imports) => {
  const {
    branding,
    fastLogin = false,
    onLogEvent,
    onLogin,
    onNotificationPermit
  } = imports

  const unwatchLoggedIn = account.watch('loggedIn', loggedIn => {
    if (!loggedIn) dispatch({ type: 'RESET_APP' })
  })

  if (!fastLogin) {
    await refreshTouchId(account).catch(e => {
      console.log(e) // Fail quietly
    })
  }

  const touchIdInformation =
    fastLogin || onLogin == null
      ? undefined
      : {
          isTouchSupported: (await getSupportedBiometryType()) !== false,
          isTouchEnabled: await isTouchEnabled(account)
        }

  if (isAbandoned()) {
    // This logout must not reset the scene the user has moved on to:
    unwatchLoggedIn()
    await account.logout()
    return
  }

  if (onLogin != null) onLogin(account, touchIdInformation)

  if (imports.customPermissionsFunction != null) {
    imports.customPermissionsFunction()
  } else if (!fastLogin) {
    await showNotificationPermissionReminder({
      onLogEvent,
      onNotificationPermit,
      appName: branding?.appName
    }).catch(error => console.log(error))
  }

  // Hide all modals and scenes:
  Airship.clear()
  dispatch({ type: 'NAVIGATE', data: { name: 'loading', params: '' } })
}
