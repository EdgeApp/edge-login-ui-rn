import { EdgeUserInfo } from 'edge-core-js'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { routeInitialization } from '../src/actions/routeInitialization'
import { Action, Imports } from '../src/types/ReduxTypes'
import { makeRouteKeys } from '../src/util/routeKey'
import { makeUser } from './fakeUsers'

const route = (
  localUsers: EdgeUserInfo[],
  opts: Partial<Imports> = {}
): Action => {
  const imports: any = { context: { localUsers }, ...opts }
  return routeInitialization(imports)
}

describe('routeInitialization', () => {
  const alice = makeUser('alice')
  const guest = makeUser('guest', { username: undefined })

  it('opens the login scene on a saved account', () => {
    assert.deepEqual(route([alice]), {
      type: 'NAVIGATE',
      data: {
        name: 'login',
        params: { loginId: 'alice', username: 'user-alice' }
      }
    })
  })
  it('names a guest by loginId on a password route', () => {
    for (const initialRoute of [
      'login-password',
      'login-password-light'
    ] as const) {
      assert.deepEqual(route([guest], { initialRoute }), {
        type: 'NAVIGATE',
        data: {
          name: 'login',
          params: { loginId: 'guest', username: undefined, passwordOnly: true }
        }
      })
    }
  })
  it('prefers the account the host asked for', () => {
    const action = route([alice], { initialUserInfo: guest })
    assert(action.type === 'NAVIGATE' && action.data.name === 'login')
    assert.equal(action.data.params.loginId, 'guest')
  })
  it('opens the landing scene without an account or for a recovery', () => {
    const landing = {
      type: 'NAVIGATE',
      data: { name: 'landing', params: {} }
    }
    assert.deepEqual(route([]), landing)
    assert.deepEqual(route([alice], { recoveryKey: 'abc' }), landing)
  })
})

describe('makeRouteKeys', () => {
  it('changes for a repeat navigation', () => {
    const first = { name: 'login', params: { loginId: 'alice' } }
    const repeat = { name: 'login', params: { loginId: 'alice' } }
    const getRouteKey = makeRouteKeys()
    assert.equal(getRouteKey(first), getRouteKey(first))
    assert.notEqual(getRouteKey(first), getRouteKey(repeat))
  })
})
