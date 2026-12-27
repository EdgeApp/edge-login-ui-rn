import { makeLoginTracker } from './loginTracker'

type LoginTask = (isAbandoned: () => boolean) => Promise<void>

/**
 * Keeps a background login check apart from the user's own actions, since two
 * finished logins would both reach the host.
 */
export interface LoginGate {
  /** Disowns everything that is still running, because the user left. */
  abandon: () => void

  /** Runs a user action and disowns a running check. One action runs at once. */
  runAction: (task: LoginTask) => Promise<void>

  /** Runs a background check, unless something else is running. */
  runCheck: (task: LoginTask) => Promise<void>
}

export function makeLoginGate(): LoginGate {
  const tracker = makeLoginTracker()
  let isActionRunning = false
  let isCheckRunning = false

  return {
    abandon() {
      tracker.abandon()
    },

    async runAction(task) {
      if (isActionRunning) return
      isActionRunning = true
      tracker.abandon()
      try {
        await task(tracker.start())
      } finally {
        isActionRunning = false
      }
    },

    async runCheck(task) {
      if (isActionRunning || isCheckRunning) return
      isCheckRunning = true
      try {
        await task(tracker.start())
      } finally {
        isCheckRunning = false
      }
    }
  }
}
