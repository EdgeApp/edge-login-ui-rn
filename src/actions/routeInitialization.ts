import { Action, Imports } from '../types/ReduxTypes'
import { arrangeUsers } from '../util/loginUsers'

/**
 * Loading is done, so send the user to the initial route.
 */
export function routeInitialization(imports: Imports): Action {
  const {
    context,
    initialUserInfo: startupUser = arrangeUsers(context.localUsers)[0],
    recoveryKey
  } = imports

  switch (imports.initialRoute) {
    case 'login-password-light':
    case 'login-password':
      return {
        type: 'NAVIGATE',
        data: {
          name: 'login',
          params: {
            loginId: startupUser?.loginId,
            username: startupUser?.username,
            passwordOnly: true
          }
        }
      }
    case 'new-account':
      return {
        type: 'NAVIGATE',
        data: { name: 'newAccountUsername', params: {} }
      }
    case 'new-light-account': // Set pin, modified TOS
      return {
        type: 'NAVIGATE',
        data: { name: 'newAccountPin', params: {} }
      }
    case 'login':
    default:
      if (startupUser == null || (recoveryKey != null && recoveryKey !== '')) {
        return {
          type: 'NAVIGATE',
          data: { name: 'landing', params: {} }
        }
      }
      return {
        type: 'NAVIGATE',
        data: {
          name: 'login',
          params: {
            loginId: startupUser.loginId,
            username: startupUser.username
          }
        }
      }
  }
}
