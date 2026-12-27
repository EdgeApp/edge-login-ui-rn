import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'

import { sendRecoveryEmail } from '../src/actions/PasswordRecoveryActions'
import { lstrings } from '../src/common/locales/strings'
import { emailLink } from './fakeNative'

const originalOpen = emailLink.openComposer
const send = async (): Promise<boolean> =>
  await sendRecoveryEmail('to@example.com', 'alice', 'recovery-key', {})

afterEach(() => {
  emailLink.openComposer = originalOpen
})

describe('sendRecoveryEmail', () => {
  it('puts the recovery key in the email', async () => {
    let body = ''
    emailLink.openComposer = async email => {
      body = email.body
    }
    assert.equal(await send(), true)
    assert.match(body, /recovery-key/)
  })
  it('reports a canceled app picker', async () => {
    emailLink.openComposer = async () => null
    assert.equal(await send(), false)
  })
  it('asks for a mail app when there is none', async () => {
    emailLink.openComposer = async () => {
      throw new Error('No email apps available')
    }
    await assert.rejects(send(), { message: lstrings.email_error_modal })
  })
  it('keeps the email out of any other error', async () => {
    emailLink.openComposer = async email => {
      const body = encodeURIComponent(email.body)
      throw new Error(`Unable to open URL: mailto:to@example.com?body=${body}`)
    }
    await assert.rejects(send(), { message: 'Unable to open URL: ***' })

    emailLink.openComposer = async () => {
      throw new Error('Cannot send recovery-key')
    }
    await assert.rejects(send(), { message: 'Cannot send ***' })
  })
})
