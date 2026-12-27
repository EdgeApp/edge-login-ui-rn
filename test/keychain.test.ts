import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'

import { getLoginKey } from '../src/keychain'
import { readKeychainFile, saveKeychainStatus } from '../src/util/keychainFile'
import { nativeMethods, platform } from './fakeNative'
import { makeUser } from './fakeUsers'

const alice = makeUser('alice')
const originals = { ...nativeMethods }

beforeEach(async () => {
  const account: any = { rootLoginId: 'alice', username: 'user-alice' }
  await saveKeychainStatus(await readKeychainFile(), account, 'alice-key')
})

afterEach(() => {
  Object.assign(nativeMethods, originals)
  platform.OS = 'ios'
})

describe('getLoginKey', () => {
  for (const os of ['ios', 'android']) {
    it(`returns the saved secret on ${os}`, async () => {
      platform.OS = os
      assert.equal(await getLoginKey(alice, '', ''), 'secret for alice-key')
    })
  }
  it('returns nothing when the user cancels', async () => {
    nativeMethods.authenticateTouchID = async () => false
    assert.equal(await getLoginKey(alice, '', ''), undefined)
  })
})
