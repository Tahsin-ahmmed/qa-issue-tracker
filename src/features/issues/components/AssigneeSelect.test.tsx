import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { members, renderWithProviders, uuid } from '@/test/render'
import { AssigneeSelect, assignableMembers } from './AssigneeSelect'

describe('AssigneeSelect', () => {
  it('assigns a member and can unassign', async () => {
    const onChange = vi.fn()
    const { rerender } = renderWithProviders(<AssigneeSelect members={members} value={null} onChange={onChange} />)
    await userEvent.click(screen.getByRole('combobox', { name: 'Assignee' }))
    await userEvent.click(await screen.findByRole('option', { name: /Dana Dev/ }))
    expect(onChange).toHaveBeenCalledWith(uuid(1))
    rerender(<AssigneeSelect members={members} value={uuid(1)} onChange={onChange} />)
    await userEvent.click(screen.getByRole('combobox', { name: 'Assignee' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Unassigned' }))
    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it('limits assignees to project members on restricted projects', () => {
    expect(assignableMembers(members, { members_only: false })).toHaveLength(2)
    const restricted = assignableMembers(members, { members_only: true }, [{ project_id: 'p', organization_id: 'o', user_id: uuid(2) }])
    expect(restricted.map((m) => m.user_id)).toEqual([uuid(2)])
  })
})
