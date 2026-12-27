import { EdgeUserInfo } from 'edge-core-js'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  findSeedUser,
  findUser,
  getDisplayUsername,
  getSeedFlavor,
  isSelectedUser,
  pickPinUser,
  pickRemainingUser,
  pickSelectedFlavor,
  upgradeUser
} from '../src/util/loginUsers'
import { makeUser } from './fakeUsers'

const alice = makeUser('alice')
const passwordOnly = makeUser('bob', { pinLoginEnabled: false })
const guest = makeUser('guest', { username: undefined })
const users = [alice, passwordOnly, guest]

describe('findUser', () => {
  it('prefers the loginId over the username', () => {
    assert.equal(findUser(users, 'guest', 'user-alice'), guest)
  })
  it('falls back to an exact username', () => {
    assert.equal(findUser(users, 'missing', 'user-bob'), passwordOnly)
    assert.equal(findUser(users, undefined, 'user-b'), undefined)
  })
  it('does not match a guest by a blank username', () => {
    assert.equal(findUser(users, undefined, ''), undefined)
  })
})

describe('findSeedUser', () => {
  it('opens on the account the route names', () => {
    assert.equal(findSeedUser(users, { loginId: 'guest' }), guest)
    assert.equal(findSeedUser(users, { username: 'user-bob' }), passwordOnly)
  })
  it('keeps a username that is not saved here', () => {
    assert.equal(findSeedUser(users, { username: 'stranger' }), undefined)
  })
  it('opens on the most recent account when the route names none', () => {
    assert.equal(findSeedUser(users, {}), alice)
    assert.equal(findSeedUser([], {}), undefined)
  })
  it('leaves a password-only route without an account blank', () => {
    assert.equal(findSeedUser(users, { passwordOnly: true }), undefined)
    assert.equal(
      findSeedUser(users, { loginId: 'guest', passwordOnly: true }),
      guest
    )
  })
})

describe('getSeedFlavor', () => {
  it('uses the PIN flavor for a PIN or biometric account', () => {
    const touchUser = makeUser('t', {
      pinLoginEnabled: false,
      touchLoginEnabled: true
    })
    assert.equal(getSeedFlavor(alice, {}), 'pin')
    assert.equal(getSeedFlavor(touchUser, {}), 'pin')
  })
  it('uses the password flavor otherwise', () => {
    assert.equal(getSeedFlavor(passwordOnly, {}), 'password')
    assert.equal(getSeedFlavor(undefined, {}), 'password')
    assert.equal(getSeedFlavor(alice, { passwordOnly: true }), 'password')
  })
})

describe('pickPinUser', () => {
  it('uses the selected account even without a PIN', () => {
    assert.equal(pickPinUser(users, passwordOnly, 'user-bob'), passwordOnly)
  })
  it('falls back to the first PIN account for a blank username', () => {
    assert.equal(pickPinUser([passwordOnly, alice], undefined, ''), alice)
  })
  it('has no account for a username that is not saved here', () => {
    assert.equal(pickPinUser(users, undefined, 'stranger'), undefined)
  })
})

describe('isSelectedUser', () => {
  it('matches the selected loginId', () => {
    assert.equal(isSelectedUser(alice, 'alice', 'user-alice'), true)
    assert.equal(isSelectedUser(alice, 'guest', 'user-alice'), false)
  })
  it('matches a typed username', () => {
    assert.equal(isSelectedUser(alice, undefined, 'user-alice'), true)
    assert.equal(isSelectedUser(alice, undefined, 'user-bob'), false)
  })
  it('does not match a guest by a blank username', () => {
    assert.equal(isSelectedUser(guest, undefined, ''), false)
  })
})

describe('pickSelectedFlavor', () => {
  it('keeps the flavor for an account that supports both', () => {
    assert.equal(pickSelectedFlavor(alice, 'pin'), 'pin')
    assert.equal(pickSelectedFlavor(alice, 'password'), 'password')
  })
  it('moves a guest to the PIN flavor', () => {
    assert.equal(pickSelectedFlavor(guest, 'password'), 'pin')
  })
  it('moves an account without a PIN to the password flavor', () => {
    assert.equal(pickSelectedFlavor(passwordOnly, 'pin'), 'password')
  })
})

describe('pickRemainingUser', () => {
  it('stays on the PIN flavor with the next account that supports it', () => {
    assert.deepEqual(pickRemainingUser([passwordOnly, guest], 'pin'), {
      user: guest,
      flavor: 'pin'
    })
  })
  it('falls back to the password flavor when no account has a PIN', () => {
    assert.deepEqual(pickRemainingUser([passwordOnly], 'pin'), {
      user: passwordOnly,
      flavor: 'password'
    })
  })
  it('stays on the password flavor for an account with a username', () => {
    assert.deepEqual(pickRemainingUser([alice, guest], 'password'), {
      user: alice,
      flavor: 'password'
    })
  })
  it('moves a guest to the PIN flavor', () => {
    assert.deepEqual(pickRemainingUser([guest], 'password'), {
      user: guest,
      flavor: 'pin'
    })
  })
  it('ends on a blank password form when nothing is left', () => {
    assert.deepEqual(pickRemainingUser([], 'pin'), {
      user: undefined,
      flavor: 'password'
    })
  })
})

describe('upgradeUser', () => {
  const touchFile = [{ key: 'alice_loginId', loginId: 'alice' }]
  const isEnabled = (
    user: EdgeUserInfo,
    biometryType: 'FaceID' | false = 'FaceID'
  ): boolean => upgradeUser(user, { biometryType, touchFile }).touchLoginEnabled

  it('enables a saved login', () => {
    assert.equal(isEnabled(alice), true)
  })
  it('hides a saved login while the device reports no biometrics', () => {
    assert.equal(isEnabled(alice, false), false)
  })
  it('hides an account without a saved login', () => {
    assert.equal(isEnabled(passwordOnly), false)
  })
})

describe('getDisplayUsername', () => {
  it('names a guest by the end of its loginId', () => {
    assert.equal(getDisplayUsername(alice), 'user-alice')
    assert.equal(getDisplayUsername(guest), 'Guest Account (est)')
  })
})
