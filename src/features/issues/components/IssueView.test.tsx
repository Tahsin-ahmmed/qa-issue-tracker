import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { issue, labels, members, renderWithProviders, uuid } from '@/test/render'
import type { OrgRole } from '@/types/domain'
import { issueNavState } from '../navigation'
import { IssueView } from './IssueView'

const updateIssue = vi.fn()
let role: OrgRole = 'qa'
let userId = uuid(2)

vi.mock('../api', () => ({
  useUpdateIssue: () => ({ mutateAsync: updateIssue }),
  useSetIssueLabels: () => ({ mutate: vi.fn() }),
  useArchiveIssue: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
}))
vi.mock('../realtime', () => ({ useIssueRealtime: () => {} }))
vi.mock('@/features/auth/AuthProvider', () => ({ useUserId: () => userId }))
vi.mock('@/features/organizations/WorkspaceProvider', () => ({
  useWorkspace: () => ({ organization: { id: uuid(100) }, role, projects: [{ id: uuid(200), members_only: false }] }),
}))
vi.mock('@/features/organizations/api', () => ({ useMemberMap: () => ({ data: members, map: new Map(members.map((m) => [m.user_id, m])) }) }))
vi.mock('@/features/projects/api', () => ({ useProjectMembers: () => ({ data: [] }) }))
vi.mock('@/features/projects/labels-api', () => ({ useLabels: () => ({ data: labels }) }))
vi.mock('@/features/workflow/api', () => ({ useStages: () => ({ data: [] }), useTransitions: () => ({ data: [] }) }))
vi.mock('@/features/comments/api', () => ({ useComments: () => ({ data: [] }) }))
vi.mock('@/features/workflow/components/TransitionMenu', () => ({ TransitionMenu: () => <span>stage-menu</span> }))
vi.mock('@/features/attachments/AttachmentsPanel', () => ({ AttachmentsPanel: () => null }))
vi.mock('@/features/comments/CommentsPanel', () => ({ CommentsPanel: () => null }))
vi.mock('./RelatedIssues', () => ({ RelatedIssues: () => null }))
vi.mock('./ActivityTimeline', () => ({ ActivityTimeline: () => null }))

describe('IssueView', () => {
  beforeEach(() => {
    updateIssue.mockReset().mockResolvedValue(undefined)
    role = 'qa'
    userId = uuid(2)
  })

  it('edits the description in place', async () => {
    renderWithProviders(<IssueView issue={issue()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Edit description' }))
    const box = screen.getByRole('textbox', { name: 'Description' })
    await userEvent.clear(box)
    await userEvent.type(box, 'Button ignores clicks on Safari')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(updateIssue).toHaveBeenCalledWith({ issueId: uuid(300), patch: { description: 'Button ignores clicks on Safari' } }))
  })

  it('edits the title and empty sections can be added', async () => {
    renderWithProviders(<IssueView issue={issue()} />)
    // Empty optional sections are hidden until added from "Add details".
    expect(screen.queryByRole('button', { name: 'Edit steps to reproduce' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Add details' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Steps to reproduce' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Steps to reproduce' }), '1. Open login')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(updateIssue).toHaveBeenCalledWith({ issueId: uuid(300), patch: { steps_to_reproduce: '1. Open login' } }))
    updateIssue.mockClear()
    await userEvent.click(screen.getByRole('button', { name: 'Login button does nothing' }))
    const title = screen.getByRole('textbox', { name: 'Title' })
    await userEvent.clear(title)
    await userEvent.type(title, 'Login button is unresponsive{Enter}')
    await waitFor(() => expect(updateIssue).toHaveBeenCalledWith({ issueId: uuid(300), patch: { title: 'Login button is unresponsive' } }))
  })

  it('saves environment on blur and rejects an empty description', async () => {
    renderWithProviders(<IssueView issue={issue()} />)
    await userEvent.type(screen.getByRole('textbox', { name: 'Environment' }), 'Safari 18')
    await userEvent.tab()
    await waitFor(() => expect(updateIssue).toHaveBeenCalledWith({ issueId: uuid(300), patch: { environment: 'Safari 18' } }))

    updateIssue.mockClear()
    await userEvent.click(screen.getByRole('button', { name: 'Edit description' }))
    await userEvent.clear(screen.getByRole('textbox', { name: 'Description' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(updateIssue).not.toHaveBeenCalled()
  })

  it('is read-only for a developer who is not assigned', () => {
    role = 'developer'
    userId = uuid(9)
    renderWithProviders(<IssueView issue={issue()} />)
    expect(screen.queryByRole('button', { name: 'Edit description' })).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Environment' })).not.toBeInTheDocument()
    expect(screen.getByText('desc')).toBeInTheDocument()
  })

  it('shows the position in the list it was opened from with previous/next controls', () => {
    const state = issueNavState(['WEB-0003', 'WEB-0007', 'WEB-0009'], { label: 'Board', to: '/board' })
    renderWithProviders(<IssueView issue={issue()} />, [{ pathname: '/issues/WEB-0007', state }])
    expect(screen.getByText('2 / 3')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next issue (J)' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Previous issue (K)' })).toBeEnabled()
    expect(screen.getByRole('link', { name: 'Board' })).toHaveAttribute('href', '/board')
  })

  it('hides list navigation when opened directly', () => {
    renderWithProviders(<IssueView issue={issue()} />)
    expect(screen.queryByRole('button', { name: 'Next issue (J)' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Issues' })).toHaveAttribute('href', '/issues')
  })
})
