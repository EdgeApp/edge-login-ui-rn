import { EdgeAccount } from 'edge-core-js'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  makeLoginTracker,
  runBiometricLogin,
  settleLogin
} from '../src/util/loginTracker'

const makeAccount = (log: string[]): EdgeAccount => {
  const account: Partial<EdgeAccount> = {
    async logout() {
      log.push('logout')
    }
  }
  return account as EdgeAccount
}

describe('makeLoginTracker', () => {
  it('disowns running logins but not later ones', () => {
    const tracker = makeLoginTracker()
    const isFirstAbandoned = tracker.start()
    assert.equal(isFirstAbandoned(), false)

    tracker.abandon()
    const isSecondAbandoned = tracker.start()
    assert.equal(isFirstAbandoned(), true)
    assert.equal(isSecondAbandoned(), false)
  })
})

describe('settleLogin', () => {
  it('finishes a login the user still wants', async () => {
    const log: string[] = []
    const tracker = makeLoginTracker()
    await settleLogin(makeAccount(log), tracker.start(), async () => {
      log.push('login')
    })
    assert.deepEqual(log, ['login'])
  })
  it('logs out when the user leaves before the server answers', async () => {
    const log: string[] = []
    const tracker = makeLoginTracker()
    let answer: (account: EdgeAccount) => void = () => {}
    const request = new Promise<EdgeAccount>(resolve => {
      answer = resolve
    })

    const isAbandoned = tracker.start()
    const login = request.then(async account => {
      await settleLogin(account, isAbandoned, async () => {
        log.push('login')
      })
    })
    tracker.abandon()
    answer(makeAccount(log))
    await login
    assert.deepEqual(log, ['logout'])
  })
})

describe('runBiometricLogin', () => {
  const run = async (
    getLoginKey: () => Promise<string | undefined>,
    isAbandoned: () => boolean = () => false
  ): Promise<string[]> => {
    const log: string[] = []
    await runBiometricLogin({
      getLoginKey,
      isAbandoned,
      async login(loginKey) {
        log.push(`request ${loginKey}`)
        return makeAccount(log)
      },
      async onLogin() {
        log.push('login')
      }
    }).catch((error: unknown) => {
      log.push(String(error))
    })
    return log
  }

  it('logs in with the saved key', async () => {
    assert.deepEqual(await run(async () => 'key'), ['request key', 'login'])
  })
  it('sends nothing when the user refuses the prompt', async () => {
    assert.deepEqual(await run(async () => undefined), [])
  })
  it('passes on a failed read', async () => {
    const log = await run(async () => {
      throw new Error('Oops')
    })
    assert.deepEqual(log, ['Error: Oops'])
  })
  it('sends nothing when the user leaves during the prompt', async () => {
    const tracker = makeLoginTracker()
    const isAbandoned = tracker.start()
    const log = await run(async () => {
      tracker.abandon()
      return 'key'
    }, isAbandoned)
    assert.deepEqual(log, [])
  })
})
