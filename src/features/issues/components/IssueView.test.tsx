import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { issue, labels, members, renderWithProviders, uuid } from '@/test/render'
import type { OrgRole } from '@/types/domain'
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

describe('IssueView (panel)', () => {
  beforeEach(() => {
    updateIssue.mockReset().mockResolvedValue(undefined)
    role = 'qa'
    userId = uuid(2)
  })

  it('edits the description in place', async () => {
    renderWithProviders(<IssueView issue={issue()} variant="panel" onClose={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'Edit description' }))
    const box = screen.getByRole('textbox', { name: 'Description' })
    await userEvent.clear(box)
    await userEvent.type(box, 'Button ignores clicks on Safari')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(updateIssue).toHaveBeenCalledWith({ issueId: uuid(300), patch: { description: 'Button ignores clicks on Safari' } }))
  })

  it('edits the title and empty sections can be added', async () => {
    renderWithProviders(<IssueView issue={issue()} variant="panel" onClose={() => {}} />)
    expect(screen.getByRole('button', { name: 'Edit steps to reproduce' })).toHaveTextContent('Add steps to reproduce')
    await userEvent.click(screen.getByRole('button', { name: 'Login button does nothing' }))
    const title = screen.getByRole('textbox', { name: 'Title' })
    await userEvent.clear(title)
    await userEvent.type(title, 'Login button is unresponsive{Enter}')
    await waitFor(() => expect(updateIssue).toHaveBeenCalledWith({ issueId: uuid(300), patch: { title: 'Login button is unresponsive' } }))
  })

  it('saves environment on blur and rejects an empty description', async () => {
    renderWithProviders(<IssueView issue={issue()} variant="panel" onClose={() => {}} />)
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
    renderWithProviders(<IssueView issue={issue()} variant="panel" onClose={() => {}} />)
    expect(screen.queryByRole('button', { name: 'Edit description' })).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Environment' })).not.toBeInTheDocument()
    expect(screen.getByText('desc')).toBeInTheDocument()
  })
})
