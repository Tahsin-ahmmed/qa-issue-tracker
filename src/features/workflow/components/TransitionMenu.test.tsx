import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { issue, renderWithProviders, stage, uuid } from '@/test/render'
import { TransitionMenu } from './TransitionMenu'

const mutateAsync = vi.fn()
vi.mock('@/features/issues/api', () => ({
  useTransitionIssue: () => ({ mutateAsync, isPending: false }),
}))

const stages = [
  stage(20, 'QA Testing', 4), stage(21, 'QA Failed', 5, { qa_outcome: 'failed' }),
  stage(22, 'QA Passed', 6, { qa_outcome: 'passed', category: 'done' }), stage(23, 'Closed', 7),
]
const base = { stages }

describe('TransitionMenu', () => {
  beforeEach(() => mutateAsync.mockReset().mockResolvedValue({}))

  it('lets any role move to any stage, including QA Passed and Closed', async () => {
    renderWithProviders(<TransitionMenu issue={issue()} ctx={{ ...base, role: 'developer', userId: uuid(9) }} />)
    await userEvent.click(screen.getByRole('button', { name: /Stage: QA Testing/ }))
    for (const name of [/QA Passed/, /QA Failed/, /Closed/]) {
      expect(await screen.findByRole('menuitem', { name })).not.toHaveAttribute('data-disabled')
    }
    await userEvent.click(screen.getByRole('menuitem', { name: /Closed/ }))
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ issueId: uuid(300), toStageId: uuid(23), comment: undefined }))
  })

  it('disables every stage for an archived issue', async () => {
    renderWithProviders(<TransitionMenu issue={issue({ archived_at: '2026-01-01T00:00:00Z' })} ctx={{ ...base, role: 'admin', userId: uuid(5) }} />)
    await userEvent.click(screen.getByRole('button', { name: /Stage: QA Testing/ }))
    expect(await screen.findByRole('menuitem', { name: /Closed/ })).toHaveTextContent('archived')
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
