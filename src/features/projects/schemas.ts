import { z } from 'zod'

export const projectSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  key: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9]{1,9}$/, '2–10 characters: letters and digits, starting with a letter'),
  description: z.string().trim().max(2000),
})
export type ProjectValues = z.infer<typeof projectSchema>

export const organizationSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
})
export type OrganizationValues = z.infer<typeof organizationSchema>

/** Suggests a project key from its name: "Mobile App" -> "MA", "Website" -> "WEB". */
export function suggestProjectKey(name: string): string {
  const words = name.toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean)
  if (words.length === 0) return ''
  let key = words.length === 1 ? words[0].slice(0, 3) : words.map((w) => w[0]).join('').slice(0, 5)
  key = key.replace(/^[0-9]+/, '')
  return key.length >= 2 ? key : (key + 'PRJ').slice(0, 3)
}
