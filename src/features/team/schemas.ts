import { z } from 'zod'

export const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address')),
  role: z.enum(['admin', 'qa', 'developer']),
})
export type InviteValues = z.infer<typeof inviteSchema>
