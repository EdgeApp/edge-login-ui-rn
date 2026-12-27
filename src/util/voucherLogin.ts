import { EdgeAccount, EdgeLoginMessage } from 'edge-core-js'

import { settleLogin } from './loginTracker'

/**
 * Logs in once another device has approved or rejected the voucher. The user
 * can leave, or start another login, while either request is running. Returns
 * true if the voucher is still waiting.
 */
export async function checkVoucherLogin(opts: {
  fetchMessages: () => Promise<EdgeLoginMessage[]>
  isAbandoned: () => boolean
  login: () => Promise<EdgeAccount>
  onLogin: (account: EdgeAccount) => Promise<void>
  onRetry: () => void
  voucherId: string
}): Promise<boolean> {
  const { fetchMessages, isAbandoned, login, onLogin, onRetry } = opts

  const messages = await fetchMessages()
  if (isAbandoned()) return false
  const isPending = messages.some(message =>
    message.pendingVouchers.some(
      voucher => voucher.voucherId === opts.voucherId
    )
  )
  if (isPending) return true

  onRetry()
  const account = await login()
  await settleLogin(account, isAbandoned, async () => await onLogin(account))
  return false
}

/**
 * Shows the errors of a repeating task. The same failure on every pass is shown
 * once, until the caller clears it.
 */
export function makeRepeatErrorFilter(
  onError: (error: unknown) => void
): { clear: () => void; report: (error: unknown) => void } {
  let lastError: string | undefined
  return {
    clear() {
      lastError = undefined
    },
    report(error) {
      const text = String(error)
      if (text === lastError) return
      lastError = text
      onError(error)
    }
  }
}
