// Runs the real src/keychain.ts, src/actions/TouchActions.ts,
// src/reducers/TouchReducer.ts, src/hooks/useLocalUsers.ts,
// and src/components/services/TouchStateRefresher.tsx
// on a fake native module, a fake disk, and a fake app state.
// The rules are in docs/biometric-login-policy.md.

import type { EdgeAccount, EdgeUserInfo } from 'edge-core-js'
import assert from 'node:assert/strict'
import Module from 'node:module'
import { beforeEach, describe, it } from 'node:test'
import type { AppStateStatus } from 'react-native'

import type { LoginUserInfo } from '../src/hooks/useLocalUsers'
import type { TouchState } from '../src/reducers/TouchReducer'
import type { Action, Dispatch, Imports } from '../src/types/ReduxTypes'
import type { KeychainInfo } from '../src/util/keychainFile'

// ---------------------------------------------------------------------
// Fake device
// ---------------------------------------------------------------------

type OS = 'ios' | 'android'

const SECRET = 'a-fake-login-key'
const Platform: { OS: OS } = { OS: 'ios' }

let enrollment = ''
let file: KeychainInfo[] = []
let checkedKeys: string[] = []
let failedMethod: string | undefined
let beforeSave = async (): Promise<void> => {}
const secrets = new Map<string, string>()
const states = new Map<string, string>()

function reset(os: OS): void {
  Platform.OS = os
  enrollment = 'first'
  file = []
  checkedKeys = []
  failedMethod = undefined
  beforeSave = async () => {}
  secrets.clear()
  states.clear()
}

function maybeFail(method: string): void {
  if (method === failedMethod) throw new Error(`${method} failed`)
}

const AbcCoreJsUi = {
  supportsTouchId: async () => true,
  getSupportedBiometryType: async () =>
    Platform.OS === 'ios' ? 'FaceID' : 'Fingerprint',
  async hasValidKeychainString(key: string) {
    checkedKeys.push(key)
    maybeFail('hasValidKeychainString')
    return secrets.has(key) && states.get(key) === enrollment
  },
  async hasUntrackedKeychainString(key: string) {
    // Android has no such method, but an answer here shows a wrong call:
    maybeFail('hasUntrackedKeychainString')
    return secrets.has(key) && !states.has(key)
  },
  async setKeychainString(secret: string, key: string) {
    await beforeSave()
    maybeFail('setKeychainString')
    states.set(key, enrollment)
    secrets.set(key, secret)
  },
  async clearKeychain(key: string) {
    maybeFail('clearKeychain')
    secrets.delete(key)
    states.delete(key)
  },
  getKeychainString: async (key: string) => secrets.get(key),
  authenticateTouchID: async () => true,
  getKeychainStringWithFingerprint: async (key: string) => secrets.get(key)
}

const disklet = {
  getText: async () => JSON.stringify({ logins: file }),
  async setText(path: string, text: string) {
    file = JSON.parse(text).logins
  }
}

let appState: AppStateStatus = 'active'
const appStateListeners = new Set<(state: AppStateStatus) => void>()

const AppState = {
  get currentState() {
    return appState
  },
  addEventListener(name: string, listener: (state: AppStateStatus) => void) {
    appStateListeners.add(listener)
    return { remove: () => appStateListeners.delete(listener) }
  }
}

let dispatchCount = 0
let unmount = (): void => {}

const fakeModules: { [name: string]: unknown } = {
  disklet: { makeReactNativeDisklet: () => disklet },
  'react-native': { AppState, NativeModules: { AbcCoreJsUi }, Platform },
  './AirshipInstance': { showError: assert.ifError },

  // Nothing here renders, and this repo does not install react:
  react: {
    useEffect(effect: () => () => void) {
      unmount = effect()
    }
  },
  'react-redux': {
    useDispatch: () => async () => {
      ++dispatchCount
    }
  }
}

// The fakes must be in place before the real files load,
// so those use `require` below instead of `import`:
const loader = Module as typeof Module & {
  _load: (name: string, ...rest: unknown[]) => unknown
}
const realLoad = loader._load
loader._load = function (name, ...rest) {
  return fakeModules[name] ?? realLoad.call(this, name, ...rest)
}

const {
  disableTouchId,
  enableTouchId,
  getLoginKey,
  isTouchEnabled,
  refreshTouchId
}: typeof import('../src/keychain') = require('../src/keychain')
const {
  loadTouchState
}: typeof import('../src/actions/TouchActions') = require('../src/actions/TouchActions')
const {
  TouchStateRefresher
}: typeof import('../src/components/services/TouchStateRefresher') = require('../src/components/services/TouchStateRefresher')
const {
  choosePinLogin,
  upgradeUser
}: typeof import('../src/hooks/useLocalUsers') = require('../src/hooks/useLocalUsers')
const {
  touch
}: typeof import('../src/reducers/TouchReducer') = require('../src/reducers/TouchReducer')

// ---------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------

type SavedState = 'current' | 'missing' | 'changed'

const keyOf = (loginId: string): string => `${loginId}_loginId`

function makeUser(loginId: string, username?: string): EdgeUserInfo {
  return {
    keyLoginEnabled: true,
    loginId,
    pinLoginEnabled: true,
    username
  }
}

/** Puts a saved biometric login on the device. */
function saveLogin(
  user: EdgeUserInfo,
  savedState: SavedState,
  row: KeychainInfo = { key: keyOf(user.loginId), loginId: user.loginId }
): void {
  const { key } = row
  if (key === false) return
  file.push(row)
  secrets.set(key, SECRET)
  if (savedState === 'current') states.set(key, enrollment)
  if (savedState === 'changed') states.set(key, 'another')
}

const getState = (): never => {
  throw new Error('Nothing here reads the state')
}

/** Lists the accounts that show the biometric button. */
async function usersWithButton(
  ...localUsers: EdgeUserInfo[]
): Promise<EdgeUserInfo[]> {
  const imports: unknown = { context: { localUsers } }
  let state: TouchState = touch(undefined, { type: 'RESET_APP' })
  const dispatch = (action: Action): void => {
    state = touch(state, action)
  }
  await loadTouchState()(dispatch as Dispatch, getState, imports as Imports)
  return localUsers.filter(user => upgradeUser(user, state).touchLoginEnabled)
}

function makeAccount(user: EdgeUserInfo, keyLogin: boolean): EdgeAccount {
  const account: Partial<EdgeAccount> = {
    getLoginKey: async () => SECRET,
    isDuressAccount: false,
    keyLogin,
    rootLoginId: user.loginId,
    username: user.username
  }
  return account as EdgeAccount
}

/** Makes the next save wait, and tells when it has started. */
function holdSave(): { started: Promise<void>; finish: () => void } {
  let finish = (): void => {}
  const held = new Promise<void>(resolve => {
    finish = resolve
  })
  const started = new Promise<void>(resolve => {
    beforeSave = async () => {
      beforeSave = async () => {}
      resolve()
      await held
    }
  })
  return { started, finish }
}

const biometricLogin = (user: EdgeUserInfo): EdgeAccount =>
  makeAccount(user, true)

const pinLogin = (user: EdgeUserInfo): EdgeAccount => makeAccount(user, false)

/** Checks the button, the login itself, and the renewal after it. */
async function checkBiometricLogin(
  user: EdgeUserInfo,
  expected: boolean
): Promise<void> {
  const key = keyOf(user.loginId)
  const stateBefore = states.get(key)

  assert.deepEqual(await usersWithButton(user), expected ? [user] : [])
  assert.equal(
    await getLoginKey(user, 'prompt', 'fallback'),
    expected ? SECRET : undefined
  )
  await refreshTouchId(biometricLogin(user))
  assert.equal(states.get(key), expected ? enrollment : stateBefore)
}

// ---------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------

console.log = () => {} // The library logs each refusal

describe('biometric login', () => {
  beforeEach(() => reset('ios'))

  for (const os of ['ios', 'android'] as const) {
    for (const username of ['alice', undefined]) {
      for (const savedState of ['current', 'missing', 'changed'] as const) {
        const expected =
          savedState === 'current' ||
          (savedState === 'missing' && os === 'ios' && username == null)
        const onOff = expected ? 'on' : 'off'
        const account = username == null ? 'without' : 'with'

        it(`${os}: is ${onOff} for an account ${account} a username, ${savedState} state`, async () => {
          reset(os)
          const user = makeUser('id1', username)
          saveLogin(user, savedState)
          await checkBiometricLogin(user, expected)
        })
      }
    }
  }

  for (const method of [
    'hasValidKeychainString',
    'hasUntrackedKeychainString'
  ]) {
    it(`is off while ${method} fails`, async () => {
      const user = makeUser('id1')
      saveLogin(user, 'missing')
      failedMethod = method
      await checkBiometricLogin(user, false)

      failedMethod = undefined
      await checkBiometricLogin(user, true)
    })
  }

  it('follows the enrollment after the first login, until a PIN login', async () => {
    const user = makeUser('id1')
    saveLogin(user, 'missing')
    await checkBiometricLogin(user, true)

    enrollment = 'second'
    await checkBiometricLogin(user, false)

    await refreshTouchId(pinLogin(user))
    await checkBiometricLogin(user, true)
  })

  it('finds rows that hold only a username', async () => {
    const alice = makeUser('id1', 'alice')
    const bob = makeUser('id2', 'bob')
    saveLogin(alice, 'current', { key: 'alice-key', username: 'alice' })
    saveLogin(bob, 'missing', { key: 'bob-key', username: 'bob' })
    assert.deepEqual(await usersWithButton(alice, bob), [alice])
    assert.equal(await getLoginKey(alice, '', ''), SECRET)
    assert.equal(await getLoginKey(bob, '', ''), undefined)
  })

  it('checks only the accounts on the device', async () => {
    const user = makeUser('id1', 'alice')
    saveLogin(user, 'current')
    saveLogin(makeUser('id2', 'bob'), 'current')
    await usersWithButton(user)
    assert.deepEqual(checkedKeys, [keyOf('id1')])
  })
})

describe('the biometric setting', () => {
  beforeEach(() => reset('android'))

  it('stays off after a PIN login, until it is turned on', async () => {
    const user = makeUser('id1', 'alice')
    saveLogin(user, 'current')
    await disableTouchId(pinLogin(user))
    await refreshTouchId(pinLogin(user))
    assert.equal(secrets.size, 0)
    assert.deepEqual(await usersWithButton(user), [])

    await enableTouchId(pinLogin(user))
    await checkBiometricLogin(user, true)
  })

  it('keeps the last choice made while a login is being saved', async () => {
    const alice = makeUser('id1', 'alice')
    const bob = makeUser('id2', 'bob')
    const save = holdSave()
    const changes = [refreshTouchId(pinLogin(alice))]
    await save.started
    changes.push(
      disableTouchId(pinLogin(alice)),
      enableTouchId(pinLogin(bob)),
      disableTouchId(pinLogin(bob)),
      enableTouchId(pinLogin(bob))
    )
    save.finish()
    await Promise.all(changes)

    assert.equal(await isTouchEnabled(pinLogin(alice)), false)
    assert.equal(await isTouchEnabled(pinLogin(bob)), true)
    assert.deepEqual([...secrets.keys()], [keyOf('id2')])
  })

  it('reads as the last choice made while a login is being saved', async () => {
    const alice = makeUser('id1', 'alice')
    const bob = makeUser('id2', 'bob')
    saveLogin(alice, 'current')
    const save = holdSave()
    const changes = [refreshTouchId(pinLogin(alice))]
    await save.started
    changes.push(disableTouchId(pinLogin(alice)), enableTouchId(pinLogin(bob)))
    const answers = [
      isTouchEnabled(pinLogin(alice)),
      isTouchEnabled(pinLogin(bob))
    ]
    await new Promise(resolve => setImmediate(resolve))
    save.finish()

    assert.deepEqual(await Promise.all(answers), [false, true])
    await Promise.all(changes)
  })

  it('applies to a biometric login while a login is being saved', async () => {
    const user = makeUser('id1', 'alice')
    saveLogin(user, 'current')
    const save = holdSave()
    const changes = [refreshTouchId(pinLogin(user))]
    await save.started
    changes.push(disableTouchId(pinLogin(user)))
    const loginKey = getLoginKey(user, 'prompt', 'fallback')
    await new Promise(resolve => setImmediate(resolve))
    save.finish()

    assert.equal(await loginKey, undefined)
    await Promise.all(changes)
  })

  it('stays as it was for an account with isDuressAccount set', async () => {
    const user = makeUser('id1', 'alice')
    saveLogin(user, 'current')
    const fileBefore = [...file]
    const account: EdgeAccount = {
      ...pinLogin(user),
      getLoginKey: async () => 'another-fake-login-key',
      isDuressAccount: true
    }

    await refreshTouchId(account)
    await assert.rejects(enableTouchId(account), /TouchIdNotSupportedError/)
    assert.deepEqual([...secrets], [[keyOf('id1'), SECRET]])
    assert.deepEqual(file, fileBefore)
  })

  it('turns off even if the saved login cannot be cleared', async () => {
    const user = makeUser('id1', 'alice')
    saveLogin(user, 'current')
    failedMethod = 'clearKeychain'
    await disableTouchId(pinLogin(user))
    assert.equal(await isTouchEnabled(pinLogin(user)), false)
    assert.deepEqual(await usersWithButton(user), [])

    failedMethod = undefined
    await refreshTouchId(pinLogin(user))
    assert.equal(await isTouchEnabled(pinLogin(user)), false)
  })

  it('still changes after a login that could not be saved', async () => {
    const user = makeUser('id1', 'alice')
    failedMethod = 'setKeychainString'
    await assert.rejects(refreshTouchId(pinLogin(user)), /setKeychainString/)
    assert.equal(await isTouchEnabled(pinLogin(user)), false)

    failedMethod = undefined
    await enableTouchId(pinLogin(user))
    assert.equal(await isTouchEnabled(pinLogin(user)), true)
  })
})

describe('the PIN scene', () => {
  const pinUser = (loginId: string, username?: string): LoginUserInfo => ({
    ...makeUser(loginId, username),
    touchLoginEnabled: false
  })
  const alice = pinUser('id1', 'alice')
  const bob = pinUser('id2', 'bob')
  const noQuickLogin = { ...alice, pinLoginEnabled: false }

  it('stays on an account with a PIN or biometric login', () => {
    const biometricOnly = { ...noQuickLogin, touchLoginEnabled: true }
    for (const user of [alice, biometricOnly]) {
      assert.deepEqual(choosePinLogin([bob, user], 'id1'), { userInfo: user })
    }
  })

  it('sends an account with neither to its own password login', () => {
    assert.deepEqual(choosePinLogin([bob, noQuickLogin], 'id1'), {
      userInfo: noQuickLogin,
      nextRoute: { name: 'passwordLogin', params: { username: 'alice' } }
    })
  })

  it('moves from a forgotten account to the next one it can log in', () => {
    assert.deepEqual(choosePinLogin([noQuickLogin, bob], 'id3'), {
      userInfo: bob,
      nextRoute: { name: 'pinLogin', params: { loginId: 'id2' } }
    })
  })

  it('opens an empty password login when no account is left for it', () => {
    for (const users of [[], [noQuickLogin]]) {
      assert.deepEqual(choosePinLogin(users, 'id3'), {
        userInfo: undefined,
        nextRoute: { name: 'passwordLogin', params: { username: '' } }
      })
    }
  })
})

describe('the touch state', () => {
  /** Counts the reloads while the app goes through some states. */
  function countReloads(
    start: AppStateStatus,
    ...changes: AppStateStatus[]
  ): number {
    appState = start
    dispatchCount = 0
    TouchStateRefresher({})
    for (const state of changes) {
      appState = state
      for (const listener of appStateListeners) listener(state)
    }
    unmount()
    return dispatchCount
  }

  it('reloads each time the app returns from the background', () => {
    const trip = ['inactive', 'background', 'inactive', 'active'] as const
    assert.equal(countReloads('active', ...trip), 1)
    assert.equal(countReloads('active', ...trip, ...trip), 2)
  })

  it('does not reload if the app was only inactive', () => {
    assert.equal(countReloads('active', 'inactive', 'active'), 0)
  })

  it('reloads on the first return if the app starts in the background', () => {
    assert.equal(countReloads('background', 'active', 'inactive', 'active'), 1)
  })

  it('stops listening after the login screen closes', () => {
    countReloads('active')
    assert.equal(appStateListeners.size, 0)
  })
})
