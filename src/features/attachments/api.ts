import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AppError, unwrap } from '@/lib/errors'
import { env } from '@/lib/env'
import { qk } from '@/lib/query-keys'
import { EVIDENCE_BUCKET, supabase } from '@/lib/supabase'
import type { Attachment, Issue } from '@/types/domain'
import { buildStoragePath, safeStorageName, validateUpload, type EvidenceLinkValues } from './validation'

export function useAttachments(issueId: string) {
  return useQuery({
    queryKey: qk.attachments(issueId),
    queryFn: async (): Promise<Attachment[]> =>
      unwrap(await supabase.from('attachments').select('*').eq('issue_id', issueId).order('created_at')) as Attachment[],
  })
}

/** Short-lived signed URLs for private evidence files (bucket is never public). */
export function useSignedUrls(issueId: string, paths: string[]) {
  return useQuery({
    queryKey: qk.signedUrls(issueId, paths),
    enabled: paths.length > 0,
    staleTime: 50 * 60_000,
    gcTime: 55 * 60_000,
    queryFn: async (): Promise<Record<string, string>> => {
      const data = unwrap(await supabase.storage.from(EVIDENCE_BUCKET).createSignedUrls(paths, 3600))
      const out: Record<string, string> = {}
      for (const item of data ?? []) if (item.path && item.signedUrl) out[item.path] = item.signedUrl
      return out
    },
  })
}

export async function getDownloadUrl(path: string, fileName: string) {
  const data = unwrap(await supabase.storage.from(EVIDENCE_BUCKET).createSignedUrl(path, 300, { download: fileName }))
  if (!data?.signedUrl) throw new AppError('Could not create a download link.')
  return data.signedUrl
}

/**
 * Uploads to Supabase Storage via XHR (for progress events), then records the
 * attachment metadata. RLS on storage.objects and public.attachments decides
 * whether the caller may upload to this issue; the bucket enforces size/MIME.
 */
export async function uploadEvidence(
  issue: Pick<Issue, 'id' | 'project_id' | 'organization_id'>,
  file: File,
  onProgress?: (fraction: number) => void,
): Promise<Attachment> {
  const check = validateUpload(file)
  if (!check.ok) throw new AppError(check.reason)

  const { data: sessionData } = await supabase.auth.getSession()
  const token = sessionData.session?.access_token
  if (!token) throw new AppError('Your session has expired. Please sign in again.')

  const path = buildStoragePath(issue.organization_id, issue.project_id, issue.id, safeStorageName(file.name))
  const encodedPath = path.split('/').map(encodeURIComponent).join('/')

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${env.supabaseUrl}/storage/v1/object/${EVIDENCE_BUCKET}/${encodedPath}`)
    xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    xhr.setRequestHeader('apikey', env.supabaseKey)
    xhr.setRequestHeader('x-upsert', 'false')
    xhr.setRequestHeader('Content-Type', file.type)
    xhr.setRequestHeader('cache-control', 'max-age=3600')
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(e.loaded / e.total)
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve()
      let message = 'Upload failed. Please try again.'
      if (xhr.status === 413) message = `${file.name} is larger than the 25 MB limit.`
      else if (xhr.status === 415) message = `${file.name} has an unsupported file type.`
      else if (xhr.status === 401 || xhr.status === 403) message = 'You do not have permission to upload evidence to this issue.'
      else {
        try {
          const body = JSON.parse(xhr.responseText) as { message?: string; error?: string }
          if (/mime|type/i.test(body.message ?? '')) message = `${file.name} has an unsupported file type.`
          else if (/size|large/i.test(body.message ?? '')) message = `${file.name} is larger than the 25 MB limit.`
          else if (/row-level security|unauthorized/i.test(body.message ?? '')) message = 'You do not have permission to upload evidence to this issue.'
        } catch {
          /* keep default */
        }
      }
      reject(new AppError(message))
    }
    xhr.onerror = () => reject(new AppError('Network error during upload.'))
    xhr.send(file)
  })

  const { data, error } = await supabase
    .from('attachments')
    .insert({ issue_id: issue.id, kind: 'file', storage_path: path, file_name: file.name.slice(0, 255), mime_type: file.type, size_bytes: file.size })
    .select('*')
    .single()
  if (error) {
    // Don't leave orphaned objects behind if the metadata row was rejected.
    await supabase.storage.from(EVIDENCE_BUCKET).remove([path])
    throw error
  }
  onProgress?.(1)
  return data as Attachment
}

export async function addEvidenceLink(issueId: string, values: EvidenceLinkValues): Promise<Attachment> {
  return unwrap(
    await supabase.from('attachments').insert({ issue_id: issueId, kind: 'link', url: values.url, title: values.title }).select('*').single(),
  ) as Attachment
}

export function useAttachmentMutations(issueId: string) {
  const queryClient = useQueryClient()
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: qk.attachments(issueId) })
    queryClient.invalidateQueries({ queryKey: qk.history(issueId) })
  }
  const addLink = useMutation({ mutationFn: (v: EvidenceLinkValues) => addEvidenceLink(issueId, v), onSuccess: invalidate })
  const remove = useMutation({
    mutationFn: async (attachment: Attachment) => {
      const rows = unwrap(await supabase.from('attachments').delete().eq('id', attachment.id).select('id'))
      if (!rows?.length) throw new AppError('You can only delete evidence you uploaded.')
      if (attachment.storage_path) await supabase.storage.from(EVIDENCE_BUCKET).remove([attachment.storage_path])
    },
    onSuccess: invalidate,
  })
  return { addLink, remove, invalidate }
}
