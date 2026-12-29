import { ChallengeError } from 'edge-core-js'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { runWithChallenge } from '../src/util/challengeRetry'

const challenge = new ChallengeError({
  challengeId: 'id',
  challengeUri: 'https://captcha.example'
})

/** Fails with a challenge until the task receives the solved one. */
const makeTask = (log: string[]) => async (
  challengeId?: string
): Promise<string> => {
  log.push(`task ${String(challengeId)}`)
  if (challengeId == null) throw challenge
  return 'done'
}

describe('runWithChallenge', () => {
  it('retries once the user solves the challenge', async () => {
    const log: string[] = []
    const result = await runWithChallenge(
      { cancelValue: undefined, task: makeTask(log) },
      async uri => {
        log.push(uri)
        return true
      }
    )
    assert.equal(result, 'done')
    assert.deepEqual(log, ['task undefined', challenge.challengeUri, 'task id'])
  })
  it('returns the cancel value when the user closes it', async () => {
    const result = await runWithChallenge(
      { cancelValue: 'canceled', task: makeTask([]) },
      async () => undefined
    )
    assert.equal(result, 'canceled')
  })
  it('throws the challenge when the solution fails', async () => {
    await assert.rejects(
      runWithChallenge(
        { cancelValue: undefined, task: makeTask([]) },
        async () => false
      ),
      challenge
    )
  })
  it('does not ask after the task was abandoned', async () => {
    let asked = false
    const result = await runWithChallenge(
      { cancelValue: undefined, isAbandoned: () => true, task: makeTask([]) },
      async () => {
        asked = true
        return true
      }
    )
    assert.equal(result, undefined)
    assert.equal(asked, false)
  })
  it('does not retry when the user leaves during the challenge', async () => {
    const log: string[] = []
    let hasLeft = false
    await runWithChallenge(
      {
        cancelValue: undefined,
        isAbandoned: () => hasLeft,
        task: makeTask(log)
      },
      async () => {
        hasLeft = true
        return true
      }
    )
    assert.deepEqual(log, ['task undefined'])
  })
  it('passes other errors through', async () => {
    await assert.rejects(
      runWithChallenge(
        {
          cancelValue: undefined,
          async task() {
            throw new Error('Oops')
          }
        },
        async () => true
      ),
      /Oops/
    )
  })
})
