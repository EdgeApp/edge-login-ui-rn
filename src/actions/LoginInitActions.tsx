import { EdgeLoginMessage } from 'edge-core-js'
import * as React from 'react'

import { SecurityAlertsModal } from '../components/modals/SecurityAlertsModal'
import { Airship, showError } from '../components/services/AirshipInstance'
import { scene as sceneReducer } from '../reducers/SceneReducer'
import { Action, Dispatch, GetState, Imports } from '../types/ReduxTypes'
import { launchPasswordRecovery } from './LoginAction'
import { routeInitialization } from './routeInitialization'
import { loadTouchState } from './TouchActions'

/**
 * Fires off all the things we need to do to get the login scene up & running.
 */
export const initializeLogin = () => async (
  dispatch: Dispatch,
  getState: GetState,
  imports: Imports
) => {
  const touchPromise = dispatch(loadTouchState())
  dispatch(checkSecurityMessages()).catch((error: unknown) => {
    console.warn('Cannot check the security messages: ', error)
  })

  await touchPromise

  // Handle routing using given initialRoute:
  dispatch(routeInitialization(imports))

  // Show password recovery if recoveryKey is given:
  const { recoveryKey } = imports
  if (
    (imports.initialRoute == null || imports.initialRoute === 'login') &&
    recoveryKey
  ) {
    dispatch(launchPasswordRecovery(recoveryKey)).catch(showError)
  }
}

export const maybeRouteComplete = (fallbackAction: Action) => (
  dispatch: Dispatch,
  getState: GetState,
  imports: Imports
) => {
  if (imports.initialRoute == null) {
    dispatch(fallbackAction)
    return
  }

  const sceneState = getState().scene
  const initialRouteSceneName = sceneReducer(
    sceneState,
    routeInitialization(imports)
  ).name

  if (imports.onComplete != null && initialRouteSceneName === sceneState.name) {
    imports.onComplete()
    return
  }

  dispatch(fallbackAction)
}

const checkSecurityMessages = () => async (
  dispatch: Dispatch,
  getState: GetState,
  imports: Imports
) => {
  const { context } = imports
  const messages = await context.fetchLoginMessages()

  const relevantMessages: EdgeLoginMessage[] = []
  for (const message of messages) {
    if (message.username == null) continue

    // Skip users who haven't fully logged in:
    const info = context.localUsers.find(
      info => info.username === message.username
    )
    if (info == null || !info.keyLoginEnabled) continue

    const { otpResetPending, pendingVouchers = [] } = message
    if (otpResetPending || pendingVouchers.length > 0) {
      relevantMessages.push(message)
    }
  }

  if (relevantMessages.length > 0) {
    const username = await Airship.show<string | undefined>(bridge => (
      <SecurityAlertsModal bridge={bridge} messages={relevantMessages} />
    ))
    if (username != null) {
      const info = context.localUsers.find(info => info.username === username)
      dispatch({
        type: 'NAVIGATE',
        data: {
          name: 'login',
          params:
            info != null
              ? { loginId: info.loginId }
              : { username, passwordOnly: true }
        }
      })
    }
  }
}
