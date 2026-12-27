import * as React from 'react'
import { Provider } from 'react-redux'
import { Store } from 'redux'

import { launchPasswordRecovery } from '../../actions/LoginAction'
import { RootState } from '../../reducers/RootReducer'
import { Action, Dispatch, GetState, Imports } from '../../types/ReduxTypes'
import { followPinLockouts, makeLoginStore } from '../../util/makeLoginStore'
import { showError } from './AirshipInstance'

interface Props {
  children?: React.ReactNode
  initialAction:
    | Action
    | ((dispatch: Dispatch, getState: GetState, i: Imports) => unknown)
  imports: Imports
}

/**
 * Consolidates our Redux setup logic into one place.
 */
export class ReduxStore extends React.Component<Props> {
  store: Store<RootState>
  unfollowPinLockouts: (() => void) | undefined

  constructor(props: Props) {
    super(props)
    const { imports } = this.props

    this.store = makeLoginStore(imports)

    new Promise(resolve => {
      // @ts-expect-error Flow doesn't know about thunks at this point.
      resolve(this.store.dispatch(this.props.initialAction))
    }).catch(showError)
  }

  componentDidMount() {
    this.unfollowPinLockouts = followPinLockouts(this.store)
  }

  componentWillUnmount() {
    this.unfollowPinLockouts?.()
  }

  componentDidUpdate(prev: Props) {
    const { recoveryKey } = this.props.imports
    if (recoveryKey && recoveryKey !== prev.imports.recoveryKey) {
      this.store.dispatch(launchPasswordRecovery(recoveryKey)).catch(showError)
    }
  }

  render() {
    const { children } = this.props
    // @ts-expect-error: mismatching redux versions.
    return <Provider store={this.store}>{children}</Provider>
  }
}
