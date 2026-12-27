import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'

import { lstrings } from '../src/common/locales/strings'
import { enableTouchId, getLoginKey } from '../src/keychain'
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
  it('returns nothing when the user closes the Android prompt', async () => {
    platform.OS = 'android'
    nativeMethods.getKeychainStringWithFingerprint = async () => {
      throw new Error('ErrorFingerprintNoLogin')
    }
    assert.equal(await getLoginKey(alice, '', ''), undefined)
  })
  it('throws when Android cannot read the secret', async () => {
    platform.OS = 'android'
    nativeMethods.getKeychainStringWithFingerprint = async () => {
      throw new Error('ErrorFingerprintError')
    }
    await assert.rejects(getLoginKey(alice, '', ''), {
      message: lstrings.biometric_login_unavailable
    })
  })
})

describe('enableTouchId', () => {
  it('translates a native save error', async () => {
    nativeMethods.setKeychainString = async () => {
      throw new Error('Native text')
    }
    const account: any = {
      getLoginKey: async () => 'key',
      isDuressAccount: false,
      rootLoginId: 'alice',
      username: 'user-alice'
    }
    await assert.rejects(enableTouchId(account), {
      message: lstrings.biometric_save_error
    })
  })
})
