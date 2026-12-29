import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { isLoginRunning, pressPinKey } from '../src/util/pinEntry'

describe('isLoginRunning', () => {
  it('waits for a request or a complete PIN', () => {
    assert.equal(isLoginRunning(false, ''), false)
    assert.equal(isLoginRunning(false, '123'), false)
    assert.equal(isLoginRunning(false, '1234'), true)
    assert.equal(isLoginRunning(true, ''), true)
  })
})

describe('pressPinKey', () => {
  it('adds and removes digits', () => {
    assert.equal(pressPinKey('', '1', false), '1')
    assert.equal(pressPinKey('123', '4', false), '1234')
    assert.equal(pressPinKey('12', 'back', false), '1')
    assert.equal(pressPinKey('', 'back', false), '')
  })
  it('ignores every key while locked', () => {
    assert.equal(pressPinKey('123', '4', true), undefined)
    assert.equal(pressPinKey('123', 'back', true), undefined)
  })
  it('ignores every key once the PIN is complete', () => {
    assert.equal(pressPinKey('1234', '5', false), undefined)
    assert.equal(pressPinKey('1234', 'back', false), undefined)
  })
})
