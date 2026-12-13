import { describe, expect, it } from 'vitest'
import { DEFAULT_VIEW_OPTIONS, isDefaultView, loadViewOptions } from './view-options'

describe('view options', () => {
  it('falls back to defaults for missing or malformed data', () => {
    expect(loadViewOptions('all', null)).toEqual(DEFAULT_VIEW_OPTIONS)
    expect(loadViewOptions('all', '{nope')).toEqual(DEFAULT_VIEW_OPTIONS)
  })

  it('keeps valid saved values and drops unknown ones', () => {
    const o = loadViewOptions('mine', JSON.stringify({ view: 'board', props: ['labels', 'bogus', 'id'], boardOrder: 'due', showEmptyColumns: false }))
    expect(o).toEqual({ view: 'board', props: ['id', 'labels'], boardOrder: 'due', showEmptyColumns: false })
    expect(loadViewOptions('all', JSON.stringify({ view: 'grid', boardOrder: 'x' }))).toMatchObject({ view: 'list', boardOrder: 'priority' })
  })

  it('detects customised views', () => {
    expect(isDefaultView(DEFAULT_VIEW_OPTIONS)).toBe(true)
    expect(isDefaultView({ ...DEFAULT_VIEW_OPTIONS, view: 'board' })).toBe(true)
    expect(isDefaultView({ ...DEFAULT_VIEW_OPTIONS, props: ['id'] })).toBe(false)
  })
})
