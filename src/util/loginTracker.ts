import { EdgeAccount } from 'edge-core-js'

/**
 * A login request cannot be canceled, so this tells it whether the scene that
 * started it still wants the outcome.
 */
export interface LoginTracker {
  /** Disowns every login that is still running. */
  abandon: () => void

  /** Returns a check that turns true once the new login is disowned. */
  start: () => () => boolean
}

export function makeLoginTracker(): LoginTracker {
  let generation = 0
  return {
    abandon() {
      ++generation
    },
    start() {
      const started = generation
      return () => started !== generation
    }
  }
}

/** Finishes a login the user still wants, and logs out one they do not. */
export async function settleLogin(
  account: EdgeAccount,
  isAbandoned: () => boolean,
  onLogin: () => Promise<void>
): Promise<void> {
  if (isAbandoned()) {
    await account.logout()
    return
  }
  await onLogin()
}

/**
 * Reads the saved login key behind a biometric prompt, then logs in with it.
 * The user can leave while the prompt or the request is still open.
 */
export async function runBiometricLogin(opts: {
  getLoginKey: () => Promise<string | undefined>
  isAbandoned: () => boolean
  login: (loginKey: string) => Promise<EdgeAccount>
  onLogin: (account: EdgeAccount) => Promise<void>
}): Promise<void> {
  const { getLoginKey, isAbandoned, login, onLogin } = opts

  const loginKey = await getLoginKey()
  if (loginKey == null || isAbandoned()) return

  const account = await login(loginKey)
  await settleLogin(account, isAbandoned, async () => await onLogin(account))
}
