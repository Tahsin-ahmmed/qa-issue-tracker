import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { labels, members, renderWithProviders } from '@/test/render'
import { IssueForm } from './IssueForm'

describe('IssueForm', () => {
  it('requires a title and description', async () => {
    const onSubmit = vi.fn()
    renderWithProviders(<IssueForm members={members} labels={labels} submitLabel="Create issue" onSubmit={onSubmit} />)
    await userEvent.click(screen.getByRole('button', { name: 'Create issue' }))
    expect(await screen.findByText('Title must be at least 3 characters')).toBeInTheDocument()
    expect(screen.getByText('Description is required')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('submits a complete bug report with defaults', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    renderWithProviders(<IssueForm members={members} labels={labels} submitLabel="Create issue" onSubmit={onSubmit} />)
    await userEvent.type(screen.getByLabelText(/^Title/), 'Checkout total wrong')
    await userEvent.type(screen.getByLabelText(/^Description/), 'Tax is not included')
    await userEvent.type(screen.getByLabelText('Steps to reproduce'), '1. Add item')
    await userEvent.type(screen.getByLabelText('Environment'), 'Chrome 131')
    await userEvent.click(screen.getByRole('button', { name: 'Create issue' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      title: 'Checkout total wrong', description: 'Tax is not included', steps_to_reproduce: '1. Add item',
      environment: 'Chrome 131', priority: 'medium', severity: 'major', assignee_id: null, label_ids: [], due_date: null,
    })
  })

  it('disables the assignee control when assignment is not permitted', () => {
    renderWithProviders(<IssueForm members={members} labels={labels} submitLabel="Save" canAssign={false} onSubmit={vi.fn()} />)
    expect(screen.getByRole('combobox', { name: 'Assignee' })).toBeDisabled()
    expect(screen.getByText('You cannot change the assignee.')).toBeInTheDocument()
  })
})
