import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AppError, unwrap } from '@/lib/errors'
import { qk } from '@/lib/query-keys'
import { supabase } from '@/lib/supabase'
import type { StageCategory, QaOutcome, WorkflowStage } from '@/types/domain'
import { sortStages } from './rules'

export function useStages(projectId: string | null | undefined) {
  return useQuery({
    queryKey: qk.stages(projectId ?? 'none'),
    enabled: Boolean(projectId),
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<WorkflowStage[]> =>
      sortStages(unwrap(await supabase.from('workflow_stages').select('*').eq('project_id', projectId!)) as WorkflowStage[]),
  })
}

export interface StageInput {
  name: string
  color: string
  category: StageCategory
  is_terminal: boolean
  is_qa_queue: boolean
  qa_outcome: QaOutcome | null
}

function useInvalidateWorkflow(projectId: string) {
  const queryClient = useQueryClient()
  return () => {
    queryClient.invalidateQueries({ queryKey: qk.stages(projectId) })
    queryClient.invalidateQueries({ queryKey: qk.issues() })
  }
}

export function useWorkflowMutations(projectId: string) {
  const invalidate = useInvalidateWorkflow(projectId)
  const opts = { onSuccess: invalidate }

  const createStage = useMutation({
    ...opts,
    mutationFn: async ({ input, position }: { input: StageInput; position: number }) => {
      unwrap(await supabase.from('workflow_stages').insert({ ...input, project_id: projectId, position }))
    },
  })
  const updateStage = useMutation({
    ...opts,
    mutationFn: async ({ id, input }: { id: string; input: Partial<StageInput> }) => {
      const rows = unwrap(await supabase.from('workflow_stages').update(input).eq('id', id).select('id'))
      if (!rows?.length) throw new AppError('Only admins can configure the workflow.')
    },
  })
  const deleteStage = useMutation({
    ...opts,
    mutationFn: async (id: string) => {
      const rows = unwrap(await supabase.from('workflow_stages').delete().eq('id', id).select('id'))
      if (!rows?.length) throw new AppError('Only admins can configure the workflow.')
    },
  })
  const setInitial = useMutation({
    ...opts,
    mutationFn: async (id: string) => {
      unwrap(await supabase.rpc('set_initial_stage', { p_stage: id }))
    },
  })
  const reorder = useMutation({
    ...opts,
    mutationFn: async (ids: string[]) => {
      unwrap(await supabase.rpc('reorder_stages', { p_project: projectId, p_stage_ids: ids }))
    },
  })

  return { createStage, updateStage, deleteStage, setInitial, reorder }
}
