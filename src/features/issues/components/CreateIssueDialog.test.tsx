import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { labels, members, renderWithProviders, stage, uuid } from '@/test/render'
import { CreateIssueDialog } from './CreateIssueDialog'

const createIssue = vi.fn()
const uploadEvidence = vi.fn()
const project = {
  id: uuid(200), organization_id: uuid(100), key: 'WEB', name: 'Website', status: 'active',
  members_only: false, allow_developer_create_issues: false, allow_developer_qa_verify: false,
}

vi.mock('../api', () => ({ useCreateIssue: () => ({ mutateAsync: createIssue }) }))
vi.mock('@/features/attachments/api', () => ({
  uploadEvidence: (...args: unknown[]) => uploadEvidence(...args),
  addEvidenceLink: vi.fn(),
}))
vi.mock('@/features/organizations/WorkspaceProvider', () => ({
  useWorkspace: () => ({ organization: { id: uuid(100), name: 'Acme' }, role: 'qa', projects: [project], project }),
}))
vi.mock('@/features/organizations/api', () => ({ useMemberMap: () => ({ data: members }) }))
vi.mock('@/features/projects/api', () => ({ useProjectMembers: () => ({ data: [] }) }))
vi.mock('@/features/projects/labels-api', () => ({ useLabels: () => ({ data: labels }) }))
vi.mock('@/features/workflow/api', () => ({ useStages: () => ({ data: [stage(1, 'Reported', 0, { is_initial: true })] }) }))

function pasteFile(target: Element, file: File) {
  fireEvent.paste(target, {
    clipboardData: { items: [{ kind: 'file', getAsFile: () => file }], files: [file], types: ['Files'], getData: () => '' },
  })
}

describe('CreateIssueDialog', () => {
  beforeAll(() => {
    URL.createObjectURL = vi.fn(() => 'blob:preview')
    URL.revokeObjectURL = vi.fn()
  })
  beforeEach(() => {
    createIssue.mockReset().mockResolvedValue({ id: uuid(300), number: 12, project_id: project.id, organization_id: project.organization_id })
    uploadEvidence.mockReset().mockResolvedValue({})
    localStorage.clear()
  })

  it('shows project, initial stage and property chips', () => {
    renderWithProviders(<CreateIssueDialog open onOpenChange={() => {}} />)
    expect(screen.getByRole('button', { name: 'Project' })).toHaveTextContent('Website')
    expect(screen.getByText('Reported')).toBeInTheDocument()
    for (const name of [/Priority: Medium/, /Severity: Major/, /Assignee/, /Labels/, /Due date/, /More fields/]) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    }
  })

  it('keeps optional fields hidden until chosen from the more menu, and remembers the choice', async () => {
    const { unmount } = renderWithProviders(<CreateIssueDialog open onOpenChange={() => {}} />)
    expect(screen.queryByRole('button', { name: 'Environment' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Steps to reproduce')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'More fields' }))
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: /Steps to reproduce/ }))
    await userEvent.click(screen.getByRole('menuitemcheckbox', { name: /Environment/ }))
    await userEvent.keyboard('{Escape}')
    expect(await screen.findByLabelText('Steps to reproduce')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Environment' })).toBeInTheDocument()

    unmount()
    renderWithProviders(<CreateIssueDialog open onOpenChange={() => {}} />)
    expect(screen.getByLabelText('Steps to reproduce')).toBeInTheDocument()
    expect(screen.queryByLabelText('Expected result')).not.toBeInTheDocument()
  })

  it('attaches a pasted screenshot and uploads it after creating the issue', async () => {
    const onOpenChange = vi.fn()
    renderWithProviders(<CreateIssueDialog open onOpenChange={onOpenChange} />)
    await userEvent.type(screen.getByLabelText('Title'), 'Checkout button overlaps footer')
    const description = screen.getByLabelText('Description')
    pasteFile(description, new File(['png'], 'image.png', { type: 'image/png' }))

    const preview = await screen.findByRole('img')
    expect(preview.getAttribute('alt')).toMatch(/^screenshot_.*\.png$/)

    await userEvent.click(screen.getByRole('button', { name: 'Create issue' }))
    await waitFor(() => expect(createIssue).toHaveBeenCalledTimes(1))
    // Screenshot-only reports get a default description instead of failing validation.
    expect(createIssue.mock.calls[0][0].values).toMatchObject({ title: 'Checkout button overlaps footer', description: 'See attached evidence.', priority: 'medium' })
    await waitFor(() => expect(uploadEvidence).toHaveBeenCalledTimes(1))
    expect((uploadEvidence.mock.calls[0][1] as File).name).toMatch(/^screenshot_/)
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it('rejects unsupported pasted files', async () => {
    renderWithProviders(<CreateIssueDialog open onOpenChange={() => {}} />)
    pasteFile(screen.getByLabelText('Description'), new File(['x'], 'notes.pdf', { type: 'application/pdf' }))
    expect(screen.queryByRole('list', { name: 'Attached files' })).not.toBeInTheDocument()
  })

  it('validates the title and lets the user pick priority', async () => {
    renderWithProviders(<CreateIssueDialog open onOpenChange={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: /Priority: Medium/ }))
    await userEvent.click(await screen.findByRole('menuitemradio', { name: /Critical/ }))
    expect(screen.getByRole('button', { name: /Priority: Critical/ })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Create issue' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/Title must be at least 3 characters/)
    expect(createIssue).not.toHaveBeenCalled()
  })
})
