import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  stores: {} as Record<string, Map<string, Record<string, unknown>>>,
}))

function keyOf(value: Record<string, unknown>): string {
  return String(value.id ?? value.key)
}

function resetStores() {
  state.stores = {
    categories: new Map(),
    subjects: new Map(),
    records: new Map(),
    settings: new Map(),
    resources: new Map(),
    courseResources: new Map(),
  }
}

vi.mock('../schema', () => ({
  openDatabase: async () => ({
    transaction: () => ({
      objectStore: (name: string) => {
        const store = state.stores[name]
        return {
          getAll: async () => [...store.values()],
          put: async (value: Record<string, unknown>) => {
            store.set(keyOf(value), value)
          },
          add: async (value: Record<string, unknown>) => {
            store.set(keyOf(value), value)
          },
          delete: async (key: string) => {
            store.delete(key)
          },
          clear: async () => {
            store.clear()
          },
        }
      },
      done: Promise.resolve(),
      abort: () => {},
    }),
  }),
}))

import { deduplicateCourseData } from '../maintenance'

describe('deduplicateCourseData', () => {
  beforeEach(resetStores)

  it('remaps and merges course resource relations when duplicate subjects are merged', async () => {
    const categories = state.stores.categories
    const subjects = state.stores.subjects
    const records = state.stores.records
    const courseResources = state.stores.courseResources
    categories.set('cat-1', {
      id: 'cat-1',
      name: 'TYT',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    subjects.set('sub-a', {
      id: 'sub-a',
      name: 'Matematik',
      categoryId: 'cat-1',
      createdAt: '2026-01-01T00:00:00.000Z',
    })
    subjects.set('sub-b', {
      id: 'sub-b',
      name: ' matematik ',
      categoryId: 'cat-1',
      createdAt: '2026-01-02T00:00:00.000Z',
    })
    records.set('rec-1', {
      id: 'rec-1',
      date: '2026-01-03',
      subjectId: 'sub-a',
      topic: 'Problemler',
      questionCount: 10,
      createdAt: '2026-01-03T00:00:00.000Z',
      updatedAt: '2026-01-03T00:00:00.000Z',
    })
    courseResources.set('rel-a', {
      id: 'rel-a',
      resourceId: 'res-1',
      subjectId: 'sub-a',
      completed: false,
      createdAt: '2026-01-03T00:00:00.000Z',
      updatedAt: '2026-01-03T00:00:00.000Z',
    })
    courseResources.set('rel-b', {
      id: 'rel-b',
      resourceId: 'res-1',
      subjectId: 'sub-b',
      completed: true,
      completedAt: '2026-01-04T00:00:00.000Z',
      createdAt: '2026-01-03T00:00:00.000Z',
      updatedAt: '2026-01-04T00:00:00.000Z',
    })
    courseResources.set('rel-c', {
      id: 'rel-c',
      resourceId: 'res-2',
      subjectId: 'sub-b',
      completed: false,
      createdAt: '2026-01-03T00:00:00.000Z',
      updatedAt: '2026-01-03T00:00:00.000Z',
    })

    const result = await deduplicateCourseData()

    expect(result.subjectsMerged).toBe(1)
    expect([...subjects.keys()]).toEqual(['sub-a'])
    expect([...records.values()][0].subjectId).toBe('sub-a')
    const relations = [...courseResources.values()]
    expect(relations).toHaveLength(2)
    expect(relations.every((relation) => relation.subjectId === 'sub-a')).toBe(true)
    const mergedRelation = relations.find((relation) => relation.resourceId === 'res-1')
    expect(mergedRelation).toMatchObject({ id: 'rel-a', completed: true })
    expect(mergedRelation?.completedAt).toBe('2026-01-04T00:00:00.000Z')
  })

  it('does not crash on malformed study topic rows', async () => {
    state.stores.settings.set('study.topics', {
      key: 'study.topics',
      value: JSON.stringify([null, { id: 'bad' }]),
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    await expect(deduplicateCourseData()).resolves.toEqual({ categoriesMerged: 0, subjectsMerged: 0 })
  })
})
