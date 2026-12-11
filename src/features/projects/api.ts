import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { unwrap } from '@/lib/errors'
import { qk } from '@/lib/query-keys'
import { supabase } from '@/lib/supabase'
import type { Project, ProjectMember } from '@/types/domain'
import type { ProjectValues } from './schemas'

export function useProjects(orgId: string | null | undefined) {
  return useQuery({
    queryKey: qk.projects(orgId ?? 'none'),
    enabled: Boolean(orgId),
    queryFn: async (): Promise<Project[]> =>
      unwrap(
        await supabase.from('projects').select('*').eq('organization_id', orgId!).order('name'),
      ) as Project[],
  })
}

export function useCreateProject(orgId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (values: ProjectValues): Promise<Project> =>
      unwrap(
        await supabase.rpc('create_project', {
          p_org: orgId,
          p_name: values.name,
          p_key: values.key,
          p_description: values.description,
        }),
      ) as Project,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.projects(orgId) }),
  })
}

export type ProjectPatch = Partial<Pick<Project,
  'name' | 'description' | 'status' | 'allow_developer_create_issues' | 'allow_developer_qa_verify' | 'members_only'>>

export function useUpdateProject(orgId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: ProjectPatch }) => {
      const rows = unwrap(await supabase.from('projects').update(patch).eq('id', id).select('id'))
      if (!rows?.length) throw new Error('Only admins can change project settings')
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk.projects(orgId) })
      queryClient.invalidateQueries({ queryKey: qk.issues() })
    },
  })
}

export function useProjectMembers(projectId: string | null | undefined) {
  return useQuery({
    queryKey: qk.projectMembers(projectId ?? 'none'),
    enabled: Boolean(projectId),
    queryFn: async (): Promise<ProjectMember[]> =>
      unwrap(await supabase.from('project_members').select('project_id, organization_id, user_id').eq('project_id', projectId!)) as ProjectMember[],
  })
}

export function useSetProjectMember(project: Pick<Project, 'id' | 'organization_id'>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ userId, member }: { userId: string; member: boolean }) => {
      if (member) {
        unwrap(await supabase.from('project_members').insert({
          project_id: project.id, organization_id: project.organization_id, user_id: userId,
        }))
      } else {
        unwrap(await supabase.from('project_members').delete().eq('project_id', project.id).eq('user_id', userId))
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.projectMembers(project.id) }),
  })
}
