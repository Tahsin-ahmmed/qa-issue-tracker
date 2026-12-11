import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { issue, renderWithProviders, stage, uuid } from '@/test/render'
import type { WorkflowTransition } from '@/types/domain'
import { TransitionMenu } from './TransitionMenu'

const mutateAsync = vi.fn()
vi.mock('@/features/issues/api', () => ({
  useTransitionIssue: () => ({ mutateAsync, isPending: false }),
}))

const stages = [
  stage(20, 'QA Testing', 4), stage(21, 'QA Failed', 5, { qa_outcome: 'failed' }),
  stage(22, 'QA Passed', 6, { qa_outcome: 'passed', category: 'done' }), stage(23, 'Closed', 7),
]
const tr = (from: number, to: number, roles: WorkflowTransition['allowed_roles']): WorkflowTransition =>
  ({ id: `${from}-${to}`, project_id: uuid(200), from_stage_id: uuid(from), to_stage_id: uuid(to), allowed_roles: roles, requires_comment: false })
const transitions = [tr(20, 21, ['admin', 'qa']), tr(20, 22, ['admin', 'qa'])]
const base = { stages, transitions, project: { allow_developer_qa_verify: false } }

describe('TransitionMenu', () => {
  beforeEach(() => mutateAsync.mockReset().mockResolvedValue({}))

  it('shows only transitions permitted for QA', async () => {
    renderWithProviders(<TransitionMenu issue={issue()} ctx={{ ...base, role: 'qa', userId: uuid(2) }} />)
    await userEvent.click(screen.getByRole('button', { name: /Stage: QA Testing/ }))
    expect(await screen.findByRole('menuitem', { name: /QA Passed/ })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /QA Failed/ })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: /Closed/ })).not.toBeInTheDocument()
  })

  it('hides QA verification from developers', async () => {
    renderWithProviders(<TransitionMenu issue={issue()} ctx={{ ...base, role: 'developer', userId: uuid(1) }} />)
    await userEvent.click(screen.getByRole('button', { name: /Stage: QA Testing/ }))
    expect(await screen.findByText(/No transitions available/)).toBeInTheDocument()
  })

  it('requires a reason before failing QA', async () => {
    renderWithProviders(<TransitionMenu issue={issue()} ctx={{ ...base, role: 'qa', userId: uuid(2) }} />)
    await userEvent.click(screen.getByRole('button', { name: /Stage: QA Testing/ }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /QA Failed/ }))
    const submit = await screen.findByRole('button', { name: 'Mark QA Failed' })
    await userEvent.click(submit)
    expect(await screen.findByText(/Please explain the reason/)).toBeInTheDocument()
    expect(mutateAsync).not.toHaveBeenCalled()
    await userEvent.type(screen.getByLabelText(/Failure reason/), 'Still broken on Safari')
    await userEvent.click(submit)
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ issueId: uuid(300), toStageId: uuid(21), comment: 'Still broken on Safari' }))
  })

  it('passes QA directly without a comment', async () => {
    renderWithProviders(<TransitionMenu issue={issue()} ctx={{ ...base, role: 'qa', userId: uuid(2) }} />)
    await userEvent.click(screen.getByRole('button', { name: /Stage: QA Testing/ }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /QA Passed/ }))
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ issueId: uuid(300), toStageId: uuid(22), comment: undefined }))
  })
})
