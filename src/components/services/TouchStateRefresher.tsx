import * as React from 'react'
import { AppState } from 'react-native'

import { loadTouchState } from '../../actions/TouchActions'
import { useDispatch } from '../../types/ReduxTypes'
import { showError } from './AirshipInstance'

/**
 * Re-checks biometric login when the app returns from the background,
 * since enrollment changes happen in the OS settings app.
 *
 * This runs beside the router because the password scene's account list
 * leads to the PIN scene using the same touch state.
 */
export const TouchStateRefresher: React.FC = () => {
  const dispatch = useDispatch()

  React.useEffect(() => {
    // A biometric prompt only makes the app `inactive`,
    // which must not count as a return. The user can also leave
    // before this mounts, so start from the current state:
    let wasBackgrounded = AppState.currentState === 'background'
    const subscription = AppState.addEventListener('change', nextState => {
      if (nextState === 'background') {
        wasBackgrounded = true
      } else if (nextState === 'active' && wasBackgrounded) {
        wasBackgrounded = false
        dispatch(loadTouchState()).catch((error: unknown) => showError(error))
      }
    })
    return () => subscription.remove()
  }, [dispatch])

  return null
}
