import { NetworkError, PasswordError, UsernameError } from 'edge-core-js'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { sprintf } from 'sprintf-js'

import { lstrings } from '../src/common/locales/strings'
import { canSubmitPassword, getPasswordError } from '../src/util/passwordErrors'

describe('getPasswordError', () => {
  it('blames the username for an unknown account', () => {
    assert.deepEqual(getPasswordError(new UsernameError()), {
      field: 'username',
      message: lstrings.invalid_account,
      canRetry: false
    })
  })
  it('blames the password for a wrong one', () => {
    assert.deepEqual(getPasswordError(new PasswordError({})), {
      field: 'password',
      message: lstrings.invalid_credentials,
      canRetry: false
    })
  })
  it('allows another try after a wait, a lost network, or a surprise', () => {
    const cases: Array<[unknown, string]> = [
      [
        new PasswordError({ wait_seconds: 5 }),
        sprintf(lstrings.password_wait_1s, '5')
      ],
      [new NetworkError(), lstrings.network_error_generic],
      [new Error('Oops'), 'Oops'],
      ['Oops', 'Oops']
    ]
    for (const [error, message] of cases) {
      assert.deepEqual(getPasswordError(error), {
        field: 'password',
        message,
        canRetry: true
      })
    }
  })
})

describe('canSubmitPassword', () => {
  const retryable = getPasswordError(new NetworkError())
  const final = getPasswordError(new PasswordError({}))

  it('needs both fields', () => {
    assert.equal(canSubmitPassword('alice', 'secret', undefined), true)
    assert.equal(canSubmitPassword('', 'secret', undefined), false)
    assert.equal(canSubmitPassword('alice', '', undefined), false)
  })
  it('only blocks an error that the same credentials would repeat', () => {
    assert.equal(canSubmitPassword('alice', 'secret', retryable), true)
    assert.equal(canSubmitPassword('alice', 'secret', final), false)
  })
})
