import { EdgeAccount } from 'edge-core-js'
import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'

import {
  completeLogin,
  completeNewLogin
} from '../src/actions/LoginCompleteActions'
import { Action, Dispatch, Imports } from '../src/types/ReduxTypes'
import { makeLoginTracker } from '../src/util/loginTracker'
import { airship } from './fakeNative'

const makeAccount = (): EdgeAccount => {
  const account: Partial<EdgeAccount> = {
    pendingVouchers: [],
    recoveryLogin: false,
    rootLoginId: 'root-id',
    watch: () => () => {}
  }
  return account as EdgeAccount
}

/** Runs thunks and records the plain actions. */
const makeDispatch = (
  onLogin: () => void,
  overrides: Partial<Imports> = {}
): [Dispatch, Action[]] => {
  const actions: Action[] = []
  const imports: Partial<Imports> = {
    customPermissionsFunction() {},
    fastLogin: true,
    onLogin,
    skipOtpReminder: true,
    ...overrides
  }
  const dispatch: Dispatch = action => {
    if (typeof action === 'function') {
      return action(
        dispatch,
        () => {
          throw new Error('No state')
        },
        imports as Imports
      )
    }
    actions.push(action)
    return undefined as never
  }
  return [dispatch, actions]
}

const failLogin = (): void => {
  throw new Error('Host failure')
}

beforeEach(() => {
  airship.shownErrors.length = 0
})

describe('completeLogin', () => {
  it('passes on a failure of the final login step', async () => {
    const [dispatch, actions] = makeDispatch(failLogin)
    await assert.rejects(dispatch(completeLogin(makeAccount())), {
      message: 'Host failure'
    })
    assert.deepEqual(actions, [])
  })
})

describe('leaving during the final login steps', () => {
  const run = async (
    leave: boolean
  ): Promise<{ actions: Action[]; log: string[] }> => {
    const log: string[] = []
    const tracker = makeLoginTracker()
    let onLoggedIn: ((loggedIn: boolean) => void) | undefined
    const account: any = {
      ...makeAccount(),
      isDuressAccount: false,
      username: 'user',
      async getLoginKey() {
        if (leave) tracker.abandon()
        return 'login-key'
      },
      async logout() {
        log.push('logout')
        onLoggedIn?.(false)
      },
      watch(name: string, callback: (loggedIn: boolean) => void) {
        onLoggedIn = callback
        return () => {
          onLoggedIn = undefined
        }
      }
    }
    const [dispatch, actions] = makeDispatch(
      () => {
        log.push('login')
      },
      // The fast login skips the biometric steps, which are the slow ones:
      { fastLogin: false }
    )
    await dispatch(completeLogin(account, tracker.start()))
    return { actions, log }
  }

  it('hands over an account the user still wants', async () => {
    const { actions, log } = await run(false)
    assert.deepEqual(log, ['login'])
    assert.deepEqual(actions, [
      { type: 'NAVIGATE', data: { name: 'loading', params: '' } }
    ])
  })
  it('logs out and leaves the new scene alone', async () => {
    const { actions, log } = await run(true)
    assert.deepEqual(log, ['logout'])
    assert.deepEqual(actions, [])
  })
})

describe('completeNewLogin', () => {
  it('finishes the login', async () => {
    let count = 0
    const [dispatch, actions] = makeDispatch(() => {
      ++count
    })
    await dispatch(completeNewLogin(makeAccount()))
    assert.equal(count, 1)
    assert.deepEqual(airship.shownErrors, [])
    assert.deepEqual(actions, [
      { type: 'NAVIGATE', data: { name: 'loading', params: '' } }
    ])
  })
  it('shows a failure and opens the login scene on the account', async () => {
    const [dispatch, actions] = makeDispatch(failLogin)
    await dispatch(completeNewLogin(makeAccount()))
    assert.deepEqual(airship.shownErrors.map(String), ['Error: Host failure'])
    assert.deepEqual(actions, [
      {
        type: 'NAVIGATE',
        data: { name: 'login', params: { loginId: 'root-id' } }
      }
    ])
  })
})
