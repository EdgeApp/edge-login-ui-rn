import {
  Action as AnyAction,
  applyMiddleware,
  createStore,
  Middleware,
  Store
} from 'redux'
import thunk from 'redux-thunk'

import { pinErrors, PinErrorState } from '../reducers/PinErrorReducer'
import { rootReducer, RootState } from '../reducers/RootReducer'
import { Action } from '../types/ReduxActions'
import { Imports } from '../types/ReduxTypes'

/**
 * Each public screen makes its own store when it mounts, but the server keeps
 * a PIN lockout running after the screen is gone. This copy follows the PIN
 * actions of every store, including one whose screen has unmounted.
 */
let sharedPinErrors: PinErrorState = {}

/** The stores of the screens that are mounted now. */
const mountedStores = new Set<Store<RootState>>()

const sharePinErrors: Middleware = () => next => <A extends AnyAction>(
  action: A
): A => {
  // The redux typings allow any action, but our `Dispatch` only allows ours:
  const ourAction = (action as unknown) as Action
  sharedPinErrors = pinErrors(sharedPinErrors, ourAction)
  const out = next(action)

  if (ourAction.type === 'SET_PIN_ERROR' || ourAction.type === 'PIN_CHANGED') {
    for (const store of mountedStores) syncPinLockouts(store)
  }
  return out
}

function syncPinLockouts(store: Store<RootState>): void {
  store.dispatch({ type: 'SYNC_PIN_LOCKOUTS', data: sharedPinErrors })
}

/**
 * Keeps the lockouts of a mounted screen current while other stores change
 * them. Returns a function that stops this, for when the screen unmounts.
 */
export function followPinLockouts(store: Store<RootState>): () => void {
  mountedStores.add(store)
  // Catch up on anything that changed since the store was made:
  syncPinLockouts(store)
  return () => {
    mountedStores.delete(store)
  }
}

/** Makes the store for one screen, with the PIN lockouts still running. */
export function makeLoginStore(
  imports: Imports,
  now: number = Date.now()
): Store<RootState> {
  const initialState: RootState = {
    ...createStore(rootReducer).getState(),
    pinErrors: pinErrors(sharedPinErrors, {
      type: 'CLEAR_PIN_ERRORS',
      data: { now }
    })
  }
  return createStore(
    rootReducer,
    initialState,
    applyMiddleware(thunk.withExtraArgument(imports), sharePinErrors)
  )
}
