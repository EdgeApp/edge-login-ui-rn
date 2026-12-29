import {
  NetworkError,
  OtpError,
  PasswordError,
  UsernameError
} from 'edge-core-js'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { logUnknownLoginError } from '../src/util/loginErrorLog'

describe('logUnknownLoginError', () => {
  it('logs a surprise, but no expected error', t => {
    const warn = t.mock.method(console, 'warn', () => {})
    const surprise = new Error('Oops')
    const errors = [
      new NetworkError(),
      new OtpError({ otp_reset_auth: 'secret token' }),
      new PasswordError({}),
      new UsernameError(),
      surprise
    ]
    for (const error of errors) logUnknownLoginError(error)
    assert.deepEqual(
      warn.mock.calls.map(call => call.arguments[1]),
      [surprise]
    )
  })
})
