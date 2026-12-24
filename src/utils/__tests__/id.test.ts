import { describe, expect, it } from 'vitest'
import { createId } from '../id'

describe('createId', () => {
  it('returns a non-empty unique string', () => {
    const first = createId()
    const second = createId()
    expect(typeof first).toBe('string')
    expect(first.length).toBeGreaterThan(0)
    expect(first).not.toBe(second)
  })
})
