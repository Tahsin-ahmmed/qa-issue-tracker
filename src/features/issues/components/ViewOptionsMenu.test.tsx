import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '@/test/render'
import { DEFAULT_VIEW_OPTIONS } from '../view-options'
import { ViewOptionsMenu } from './ViewOptionsMenu'

function setup(view: 'list' | 'board' = 'list') {
  const handlers = { onChange: vi.fn(), onToggleProp: vi.fn(), onReset: vi.fn(), onListSort: vi.fn() }
  renderWithProviders(
    <ViewOptionsMenu options={{ ...DEFAULT_VIEW_OPTIONS, view }} listSort={{ sort: 'updated_at', dir: 'desc' }} {...handlers} />,
  )
  return handlers
}

describe('ViewOptionsMenu', () => {
  it('switches between list and board', async () => {
    const h = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Display options' }))
    expect(screen.getByRole('button', { name: /List/ })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: /Board/ }))
    expect(h.onChange).toHaveBeenCalledWith({ view: 'board' })
  })

  it('toggles display properties and flips list sort direction', async () => {
    const h = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Display options' }))
    expect(screen.getByRole('button', { name: 'Labels' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Labels' }))
    expect(h.onToggleProp).toHaveBeenCalledWith('labels')
    await userEvent.click(screen.getByRole('button', { name: /Descending/ }))
    expect(h.onListSort).toHaveBeenCalledWith('updated_at', 'asc')
    expect(screen.queryByRole('switch', { name: 'Show empty columns' })).not.toBeInTheDocument()
  })

  it('offers the empty-columns switch on the board', async () => {
    const h = setup('board')
    await userEvent.click(screen.getByRole('button', { name: 'Display options' }))
    await userEvent.click(screen.getByRole('switch', { name: 'Show empty columns' }))
    expect(h.onChange).toHaveBeenCalledWith({ showEmptyColumns: false })
  })
})
