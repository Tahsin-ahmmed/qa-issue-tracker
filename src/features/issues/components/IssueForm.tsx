import { zodResolver } from '@hookform/resolvers/zod'
import type { ReactNode } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { FormField } from '@/components/common/FormField'
import { InlineSpinner } from '@/components/common/FullPageSpinner'
import { MultiSelect } from '@/components/common/MultiSelect'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import type { Label, Member } from '@/types/domain'
import { PRIORITIES, PRIORITY_META, SEVERITIES, SEVERITY_META } from '../constants'
import { emptyIssueForm, issueFormSchema, type IssueFormInput, type IssueFormValues } from '../schemas'
import { AssigneeSelect } from './AssigneeSelect'
import { LabelChip, PriorityBadge, SeverityIndicator } from './Badges'

export function IssueForm({
  defaultValues = emptyIssueForm,
  members,
  labels,
  canAssign = true,
  showFixedIn = false,
  submitLabel,
  onSubmit,
  onCancel,
  extra,
}: {
  defaultValues?: IssueFormInput
  members: Member[]
  labels: Label[]
  canAssign?: boolean
  showFixedIn?: boolean
  submitLabel: string
  onSubmit: (values: IssueFormValues) => Promise<void>
  onCancel?: () => void
  /** Rendered between the details and the submit buttons (e.g. pending attachments). */
  extra?: ReactNode
}) {
  const {
    register, control, handleSubmit, formState: { errors, isSubmitting },
  } = useForm<IssueFormInput, unknown, IssueFormValues>({
    resolver: zodResolver(issueFormSchema),
    defaultValues,
  })

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="grid gap-6">
        <Card>
          <CardHeader><CardTitle className="text-base">Bug report</CardTitle></CardHeader>
          <CardContent className="grid gap-4">
            <FormField id="title" label="Title" error={errors.title?.message} required>
              <Input id="title" placeholder="Short summary of the problem" autoFocus aria-invalid={!!errors.title} {...register('title')} />
            </FormField>
            <FormField id="description" label="Description" error={errors.description?.message} required>
              <Textarea id="description" rows={4} placeholder="What is wrong? Include context, frequency and impact."
                aria-invalid={!!errors.description} {...register('description')} />
            </FormField>
            <FormField id="steps_to_reproduce" label="Steps to reproduce" error={errors.steps_to_reproduce?.message}>
              <Textarea id="steps_to_reproduce" rows={5} placeholder={'1. Go to …\n2. Click …\n3. Observe …'} {...register('steps_to_reproduce')} />
            </FormField>
            <div className="grid gap-4 md:grid-cols-2">
              <FormField id="expected_result" label="Expected result" error={errors.expected_result?.message}>
                <Textarea id="expected_result" rows={3} {...register('expected_result')} />
              </FormField>
              <FormField id="actual_result" label="Actual result" error={errors.actual_result?.message}>
                <Textarea id="actual_result" rows={3} {...register('actual_result')} />
              </FormField>
            </div>
          </CardContent>
        </Card>
        {extra}
      </div>

      <div className="grid content-start gap-6">
        <Card>
          <CardHeader><CardTitle className="text-base">Details</CardTitle></CardHeader>
          <CardContent className="grid gap-4">
            <FormField id="priority" label="Priority">
              <Controller control={control} name="priority" render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="priority" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PRIORITIES.map((p) => <SelectItem key={p} value={p}><PriorityBadge priority={p} /><span className="sr-only">{PRIORITY_META[p].label}</span></SelectItem>)}
                  </SelectContent>
                </Select>
              )} />
            </FormField>
            <FormField id="severity" label="Severity">
              <Controller control={control} name="severity" render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="severity" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {SEVERITIES.map((s) => <SelectItem key={s} value={s}><SeverityIndicator severity={s} /><span className="sr-only">{SEVERITY_META[s].label}</span></SelectItem>)}
                  </SelectContent>
                </Select>
              )} />
            </FormField>
            <FormField id="assignee" label="Assignee" hint={canAssign ? undefined : 'You cannot change the assignee.'}>
              <Controller control={control} name="assignee_id" render={({ field }) => (
                <AssigneeSelect id="assignee" members={members} value={field.value ?? null} onChange={field.onChange} disabled={!canAssign} />
              )} />
            </FormField>
            <FormField id="labels" label="Labels" error={errors.label_ids?.message}>
              <Controller control={control} name="label_ids" render={({ field }) => (
                <MultiSelect id="labels" placeholder="Select labels" label="Labels" value={field.value ?? []} onChange={field.onChange}
                  emptyText="No labels. Admins can add labels in settings."
                  options={labels.map((l) => ({ value: l.id, label: l.name, icon: <LabelChip label={{ name: '', color: l.color }} className="size-2.5 rounded-full p-0" /> }))} />
              )} />
            </FormField>
            <FormField id="environment" label="Environment" error={errors.environment?.message}>
              <Input id="environment" placeholder="e.g. Chrome 131 / Windows 11 / staging" {...register('environment')} />
            </FormField>
            <FormField id="found_in_version" label="Build / version" error={errors.found_in_version?.message}>
              <Input id="found_in_version" placeholder="e.g. 2.4.1 (build 318)" {...register('found_in_version')} />
            </FormField>
            {showFixedIn && (
              <FormField id="fixed_in_version" label="Fixed in version" error={errors.fixed_in_version?.message}>
                <Input id="fixed_in_version" {...register('fixed_in_version')} />
              </FormField>
            )}
            <FormField id="due_date" label="Due date" error={errors.due_date?.message}>
              <Input id="due_date" type="date" {...register('due_date')} />
            </FormField>
          </CardContent>
        </Card>
        <div className="flex justify-end gap-2">
          {onCancel && <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>}
          <Button type="submit" disabled={isSubmitting}>{isSubmitting && <InlineSpinner />} {submitLabel}</Button>
        </div>
      </div>
    </form>
  )
}
