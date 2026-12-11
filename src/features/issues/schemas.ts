import { z } from 'zod'
import { PRIORITIES, SEVERITIES } from './constants'

/** Mirrors the CHECK constraints on public.issues. */
export const issueFormSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(200, 'Title must be 200 characters or fewer'),
  description: z.string().trim().min(1, 'Description is required').max(20000, 'Description is too long'),
  steps_to_reproduce: z.string().max(20000, 'Too long'),
  expected_result: z.string().max(10000, 'Too long'),
  actual_result: z.string().max(10000, 'Too long'),
  priority: z.enum(PRIORITIES),
  severity: z.enum(SEVERITIES),
  assignee_id: z.string().uuid().nullable(),
  label_ids: z.array(z.string().uuid()).max(20, 'Too many labels'),
  environment: z.string().trim().max(200, 'Environment must be 200 characters or fewer'),
  found_in_version: z.string().trim().max(100, 'Version must be 100 characters or fewer'),
  fixed_in_version: z.string().trim().max(100, 'Version must be 100 characters or fewer'),
  due_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date')
    .nullable()
    .or(z.literal('').transform(() => null)),
})

export type IssueFormInput = z.input<typeof issueFormSchema>
export type IssueFormValues = z.output<typeof issueFormSchema>

export const emptyIssueForm: IssueFormInput = {
  title: '',
  description: '',
  steps_to_reproduce: '',
  expected_result: '',
  actual_result: '',
  priority: 'medium',
  severity: 'major',
  assignee_id: null,
  label_ids: [],
  environment: '',
  found_in_version: '',
  fixed_in_version: '',
  due_date: null,
}

export const quickIssueSchema = issueFormSchema.pick({ title: true, description: true, priority: true })

export const commentSchema = z.object({
  body: z.string().trim().min(1, 'Comment cannot be empty').max(10000, 'Comment is too long'),
})

export const transitionCommentSchema = z.object({
  comment: z.string().trim().min(3, 'Please explain the reason (at least 3 characters)').max(10000),
})
