import { asMaybeChallengeError } from 'edge-core-js'

export interface ChallengeRetryOptions<T, C> {
  cancelValue: C
  /** Turns true once nobody wants the outcome, so the user is not asked. */
  isAbandoned?: () => boolean
  saveChallenge?: (challengeId: string) => void
  task: (challengeId: string | undefined) => Promise<T>
}

/**
 * Retries a task if the first attempt throws a challenge error,
 * and the user successfully solves the challenge.
 */
export async function runWithChallenge<T, C>(
  opts: ChallengeRetryOptions<T, C>,
  solveChallenge: (challengeUri: string) => Promise<boolean | undefined>
): Promise<T | C> {
  const { cancelValue, isAbandoned = () => false, saveChallenge, task } = opts

  return await task(undefined).catch(async (error: unknown) => {
    const challengeError = asMaybeChallengeError?.(error)
    if (challengeError != null) {
      if (isAbandoned()) return cancelValue
      const result = await solveChallenge(challengeError.challengeUri)
      if (result == null) return cancelValue
      if (result) {
        saveChallenge?.(challengeError.challengeId)
        if (isAbandoned()) return cancelValue
        return await task(challengeError.challengeId)
      }
    }
    throw error
  })
}
