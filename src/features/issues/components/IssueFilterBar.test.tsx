import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { labels, members, renderWithProviders, stage } from '@/test/render'
import { DEFAULT_FILTERS } from '../filters'
import { IssueFilterBar } from './IssueFilterBar'

const props = { projects: [], stages: [stage(20, 'Reported', 0)], labels, members, singleProject: true }

describe('IssueFilterBar', () => {
  it('debounces search input and resets to page 1', async () => {
    const onChange = vi.fn()
    renderWithProviders(<IssueFilterBar filters={{ ...DEFAULT_FILTERS, page: 4 }} onChange={onChange} {...props} />)
    await userEvent.type(screen.getByLabelText('Search issues'), 'crash')
    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ search: 'crash', page: 1 }))
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('applies a priority filter from the multi-select', async () => {
    const onChange = vi.fn()
    renderWithProviders(<IssueFilterBar filters={DEFAULT_FILTERS} onChange={onChange} {...props} />)
    await userEvent.click(screen.getByRole('combobox', { name: 'Priority' }))
    await userEvent.click(await screen.findByRole('option', { name: /Critical/ }))
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ priorities: ['critical'], page: 1 }))
  })

  it('offers a clear action when filters are active', async () => {
    const onChange = vi.fn()
    renderWithProviders(<IssueFilterBar filters={{ ...DEFAULT_FILTERS, priorities: ['low'] }} onChange={onChange} {...props} />)
    await userEvent.click(screen.getByRole('button', { name: /clear/i }))
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ priorities: [], search: '' }))
  })
})
