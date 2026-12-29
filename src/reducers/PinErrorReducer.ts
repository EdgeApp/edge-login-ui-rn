import { Action } from '../types/ReduxActions'

export interface PinErrorInfo {
  readonly message: string
  /** Epoch milliseconds when the lockout ends, or 0 when there is none. */
  readonly lockedUntil: number
}

/**
 * PIN errors by loginId. A lockout belongs to one account and outlives the
 * login scene, so this cannot live in the scene. `makeLoginStore` shares the
 * lockouts between stores.
 */
export type PinErrorState = Readonly<Record<string, PinErrorInfo>>

const initialState: PinErrorState = {}

export const pinErrors = (
  state: PinErrorState = initialState,
  action: Action
): PinErrorState => {
  switch (action.type) {
    case 'SET_PIN_ERROR': {
      const { loginId, info } = action.data
      return { ...state, [loginId]: info }
    }
    case 'CLEAR_PIN_ERRORS': {
      // Keep the lockouts that have not ended yet:
      const { now } = action.data
      return filterErrors(state, info => info.lockedUntil > now)
    }
    case 'PIN_CHANGED': {
      // The server ends a lockout when the account gets a new PIN:
      const { [action.data.loginId]: _, ...rest } = state
      return rest
    }
    case 'SYNC_PIN_LOCKOUTS': {
      // Lockouts are the same everywhere, but other errors stay on the screen
      // that caused them:
      return {
        ...filterErrors(state, info => info.lockedUntil <= 0),
        ...filterErrors(action.data, info => info.lockedUntil > 0)
      }
    }
    default:
      return state
  }
}

function filterErrors(
  state: PinErrorState,
  shouldKeep: (info: PinErrorInfo) => boolean
): PinErrorState {
  return Object.fromEntries(
    Object.entries(state).filter(([, info]) => shouldKeep(info))
  )
}
