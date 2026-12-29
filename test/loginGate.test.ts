import { EdgeAccount, EdgeLoginMessage } from 'edge-core-js'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { makeLoginGate } from '../src/util/loginGate'
import {
  checkVoucherLogin,
  makeRepeatErrorFilter
} from '../src/util/voucherLogin'

const wait = (): { done: Promise<void>; finish: () => void } => {
  let finish = (): void => {}
  const done = new Promise<void>(resolve => {
    finish = resolve
  })
  return { done, finish }
}

describe('makeLoginGate', () => {
  it('disowns a running check when the user acts or leaves', async () => {
    for (const interrupt of ['action', 'leave'] as const) {
      const gate = makeLoginGate()
      const request = wait()
      let wasAbandoned: boolean | undefined
      const check = gate.runCheck(async isAbandoned => {
        await request.done
        wasAbandoned = isAbandoned()
      })
      if (interrupt === 'action') await gate.runAction(async () => {})
      else gate.abandon()
      request.finish()
      await check
      assert.equal(wasAbandoned, true, interrupt)
    }
  })
  it('runs one action at a time, and no check during it', async () => {
    const gate = makeLoginGate()
    const log: string[] = []
    const request = wait()
    const action = gate.runAction(async isAbandoned => {
      await request.done
      log.push(`first ${String(isAbandoned())}`)
    })
    await gate.runAction(async () => {
      log.push('second')
    })
    await gate.runCheck(async () => {
      log.push('check')
    })
    request.finish()
    await action
    assert.deepEqual(log, ['first false'])
  })
  it('opens again after an action fails', async () => {
    const gate = makeLoginGate()
    const action = gate.runAction(async () => {
      throw new Error('Oops')
    })
    await assert.rejects(action, { message: 'Oops' })

    let hasRun = false
    await gate.runCheck(async () => {
      hasRun = true
    })
    assert.equal(hasRun, true)
  })
})

describe('checkVoucherLogin', () => {
  const run = async (
    voucherIds: string[],
    abandonAt?: 'messages' | 'login'
  ): Promise<{ isPending: boolean; log: string[] }> => {
    const log: string[] = []
    let isAbandoned = false
    const account: Partial<EdgeAccount> = {
      async logout() {
        log.push('logout')
      }
    }
    const message: Partial<EdgeLoginMessage> = {
      pendingVouchers: voucherIds.map(voucherId => ({
        voucherId,
        activates: new Date(0),
        created: new Date(0),
        ip: '',
        ipDescription: ''
      }))
    }
    const isPending = await checkVoucherLogin({
      async fetchMessages() {
        if (abandonAt === 'messages') isAbandoned = true
        return [message as EdgeLoginMessage]
      },
      isAbandoned: () => isAbandoned,
      async login() {
        log.push('request')
        if (abandonAt === 'login') isAbandoned = true
        return account as EdgeAccount
      },
      async onLogin() {
        log.push('login')
      },
      onRetry() {},
      voucherId: 'ours'
    })
    return { isPending, log }
  }

  it('waits while the voucher is pending', async () => {
    assert.deepEqual(await run(['ours']), { isPending: true, log: [] })
  })
  it('logs in once the voucher is gone', async () => {
    assert.deepEqual(await run(['other']), {
      isPending: false,
      log: ['request', 'login']
    })
  })
  it('stops when the user leaves during either request', async () => {
    assert.deepEqual((await run([], 'messages')).log, [])
    assert.deepEqual((await run([], 'login')).log, ['request', 'logout'])
  })
})

describe('makeRepeatErrorFilter', () => {
  it('shows a repeated error once until it changes or clears', () => {
    const shown: string[] = []
    const filter = makeRepeatErrorFilter(error => {
      shown.push(String(error))
    })
    filter.report('offline')
    filter.report('offline')
    filter.report('server')
    filter.clear()
    filter.report('server')
    assert.deepEqual(shown, ['offline', 'server', 'server'])
  })
})
