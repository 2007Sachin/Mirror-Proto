// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { catalog } from '../tracks'
import { filterLibrary, firstLibraryView, recoveryPack } from './registry'

describe('practice content library', () => {
  it('references twelve unique runnable items with coverage at all levels', () => {
    const byId = new Map(catalog.map(i => [i.id, i]))
    expect(byId.size).toBe(catalog.length)
    expect(new Set(recoveryPack.itemIds).size).toBe(12)
    for (const id of recoveryPack.itemIds) expect(byId.get(id), id).toBeDefined()
    for (const level of [1, 2, 3] as const) {
      const items = filterLibrary(catalog, { ...firstLibraryView, level })
      expect(items.length).toBe(4)
      expect(items.map(i => i.track)).toEqual(expect.arrayContaining(['sql', 'python', 'stats', 'case']))
      expect(items.every(i => i.level === level)).toBe(true)
    }
  })
  it('filters the existing bank by track, difficulty and title/topic', () => {
    const rows = filterLibrary(catalog, { ...firstLibraryView, source: 'all', track: 'sql', level: 3, search: ' RETENTION ' })
    expect(rows.length).toBeGreaterThan(2)
    expect(rows.every(row => row.track === 'sql' && row.level === 3 && (row.title+' '+row.topic).toLowerCase().includes('retention'))).toBe(true)
  })
  it('ignores a hidden search when reopening the featured pack, and shows a truthful empty tier', () => {
    expect(filterLibrary(catalog, { ...firstLibraryView, search: 'no fake filter' })).toHaveLength(4)
    expect(filterLibrary(catalog, { ...firstLibraryView, source: 'all', track: 'case', level: 1, search: 'no fake filter' })).toHaveLength(0)
  })
})
