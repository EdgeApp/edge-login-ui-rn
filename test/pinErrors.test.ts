import { NetworkError, PasswordError, UsernameError } from 'edge-core-js'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { lstrings } from '../src/common/locales/strings'
import { pinErrors } from '../src/reducers/PinErrorReducer'
import { Imports } from '../src/types/ReduxTypes'
import { followPinLockouts, makeLoginStore } from '../src/util/makeLoginStore'
import {
  getPinError,
  getWaitSeconds,
  shouldKeepPinError
} from '../src/util/pinErrors'
import { makeUser } from './fakeUsers'

const NOW = 1000000
const alice = makeUser('alice')
const guest = makeUser('guest', { username: undefined })

describe('getPinError', () => {
  it('records when a lockout ends', () => {
    const error = new PasswordError({ wait_seconds: 30 })
    assert.deepEqual(getPinError(error, alice, NOW), {
      message: lstrings.invalid_pin,
      lockedUntil: NOW + 30000
    })
  })
  it('has no lockout for a plain wrong PIN', () => {
    assert.deepEqual(getPinError(new PasswordError({}), alice, NOW), {
      message: lstrings.invalid_pin,
      lockedUntil: 0
    })
  })
  it('explains an account without a PIN', () => {
    const { message } = getPinError(new UsernameError(), alice, NOW)
    assert.equal(message, lstrings.pin_not_enabled)
  })
  it('only suggests a login method the account can use offline', () => {
    const error = new NetworkError()
    const touchGuest = { ...guest, touchLoginEnabled: true }
    assert.match(
      getPinError(error, alice, NOW).message,
      /with username and password/
    )
    assert.match(getPinError(error, touchGuest, NOW).message, /biometrics/)
    assert.equal(
      getPinError(error, guest, NOW).message,
      lstrings.network_error_generic
    )
  })
  it('shows the text of an unknown error', () => {
    assert.equal(getPinError(new Error('Oops'), alice, NOW).message, 'Oops')
    assert.equal(getPinError('Oops', alice, NOW).message, 'Oops')
  })
})

describe('shouldKeepPinError', () => {
  const wrongPin = { message: 'Invalid PIN', lockedUntil: 0 }
  const lockout = { message: 'Invalid PIN', lockedUntil: NOW + 1000 }

  it('keeps any error the user is waiting for', () => {
    assert.equal(shouldKeepPinError(wrongPin, false), true)
    assert.equal(shouldKeepPinError(lockout, false), true)
  })
  it('only keeps a lockout once the user has left', () => {
    assert.equal(shouldKeepPinError(wrongPin, true), false)
    assert.equal(shouldKeepPinError(lockout, true), true)
  })
})

describe('getWaitSeconds', () => {
  it('rounds up and stops at zero', () => {
    const info = { message: '', lockedUntil: NOW + 1500 }
    assert.equal(getWaitSeconds(info, NOW), 2)
    assert.equal(getWaitSeconds(info, NOW + 1500), 0)
    assert.equal(getWaitSeconds(info, NOW + 9000), 0)
    assert.equal(getWaitSeconds(undefined, NOW), 0)
  })
})

describe('pinErrors', () => {
  const locked = { message: 'Invalid PIN', lockedUntil: NOW + 1000 }
  const plain = { message: 'Invalid PIN', lockedUntil: 0 }

  it('stores errors by account', () => {
    const state = pinErrors(
      { alice: locked },
      { type: 'SET_PIN_ERROR', data: { loginId: 'guest', info: plain } }
    )
    assert.deepEqual(state, { alice: locked, guest: plain })
  })
  it('keeps running lockouts when clearing', () => {
    const state = { alice: locked, guest: plain }
    assert.deepEqual(
      pinErrors(state, { type: 'CLEAR_PIN_ERRORS', data: { now: NOW } }),
      { alice: locked }
    )
    assert.deepEqual(
      pinErrors(state, { type: 'CLEAR_PIN_ERRORS', data: { now: NOW + 1000 } }),
      {}
    )
  })
  it('keeps lockouts across a navigation', () => {
    const state = { alice: locked }
    const data = { name: 'landing' as const, params: {} }
    assert.equal(pinErrors(state, { type: 'NAVIGATE', data }), state)
  })
  it('drops the lockout of an account with a new PIN', () => {
    const state = { alice: locked, guest: locked }
    assert.deepEqual(
      pinErrors(state, { type: 'PIN_CHANGED', data: { loginId: 'alice' } }),
      { guest: locked }
    )
  })
})

// Each mount of a public screen makes a new store:
describe('makeLoginStore', () => {
  // Only thunks read the imports, and these tests dispatch plain actions:
  const noImports: Partial<Imports> = {}
  const imports = noImports as Imports
  const locked = { message: 'Invalid PIN', lockedUntil: NOW + 1000 }
  const plain = { message: 'Invalid PIN', lockedUntil: 0 }

  it('carries running lockouts to the next store', () => {
    const first = makeLoginStore(imports, NOW)
    first.dispatch({
      type: 'SET_PIN_ERROR',
      data: { loginId: 'alice', info: locked }
    })
    first.dispatch({
      type: 'SET_PIN_ERROR',
      data: { loginId: 'guest', info: plain }
    })

    const second = makeLoginStore(imports, NOW)
    assert.deepEqual(second.getState().pinErrors, { alice: locked })
    const late = makeLoginStore(imports, NOW + 1000)
    assert.deepEqual(late.getState().pinErrors, {})
  })
  it('keeps a lockout that arrives after its screen is gone', () => {
    const first = makeLoginStore(imports, NOW)
    const second = makeLoginStore(imports, NOW)
    second.dispatch({
      type: 'SET_PIN_ERROR',
      data: { loginId: 'alice', info: locked }
    })
    first.dispatch({
      type: 'SET_PIN_ERROR',
      data: { loginId: 'guest', info: locked }
    })

    const third = makeLoginStore(imports, NOW)
    assert.deepEqual(third.getState().pinErrors, {
      alice: locked,
      guest: locked
    })
  })
  it('shares a late lockout with a mounted screen', () => {
    const first = makeLoginStore(imports, NOW)
    const second = makeLoginStore(imports, NOW)
    const unfollow = followPinLockouts(second)
    second.dispatch({
      type: 'SET_PIN_ERROR',
      data: { loginId: 'guest', info: plain }
    })
    first.dispatch({
      type: 'SET_PIN_ERROR',
      data: { loginId: 'alice', info: locked }
    })
    assert.deepEqual(second.getState().pinErrors, {
      alice: locked,
      guest: plain
    })

    first.dispatch({ type: 'PIN_CHANGED', data: { loginId: 'alice' } })
    assert.deepEqual(second.getState().pinErrors, { guest: plain })

    unfollow()
    first.dispatch({
      type: 'SET_PIN_ERROR',
      data: { loginId: 'alice', info: locked }
    })
    assert.deepEqual(second.getState().pinErrors, { guest: plain })
  })
  it('catches up on a lockout that arrives before the screen mounts', () => {
    const first = makeLoginStore(imports, NOW)
    first.dispatch({ type: 'PIN_CHANGED', data: { loginId: 'alice' } })
    const second = makeLoginStore(imports, NOW)
    first.dispatch({
      type: 'SET_PIN_ERROR',
      data: { loginId: 'alice', info: locked }
    })
    followPinLockouts(second)()
    assert.deepEqual(second.getState().pinErrors.alice, locked)
  })
  it('keeps an ordinary error on the screen that caused it', () => {
    const first = makeLoginStore(imports, NOW)
    const second = makeLoginStore(imports, NOW)
    const unfollow = followPinLockouts(second)
    first.dispatch({
      type: 'SET_PIN_ERROR',
      data: { loginId: 'bob', info: plain }
    })
    unfollow()
    assert.equal(second.getState().pinErrors.bob, undefined)
  })
  it('forgets a lockout once another screen changes the PIN', () => {
    const login = makeLoginStore(imports, NOW)
    login.dispatch({
      type: 'SET_PIN_ERROR',
      data: { loginId: 'alice', info: locked }
    })
    const changePin = makeLoginStore(imports, NOW)
    changePin.dispatch({ type: 'PIN_CHANGED', data: { loginId: 'alice' } })

    const { alice } = makeLoginStore(imports, NOW).getState().pinErrors
    assert.equal(alice, undefined)
  })
})
