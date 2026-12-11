import { z } from 'zod'

const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address'))
const password = z.string().min(8, 'Password must be at least 8 characters').max(72, 'Password is too long')

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required'),
})

export const signupSchema = z.object({
  full_name: z.string().trim().min(1, 'Name is required').max(120),
  email,
  password,
})

export const forgotPasswordSchema = z.object({ email })

export const setPasswordSchema = z
  .object({
    full_name: z.string().trim().max(120).optional(),
    password,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' })

export type LoginValues = z.infer<typeof loginSchema>
export type SignupValues = z.infer<typeof signupSchema>
export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>
export type SetPasswordValues = z.infer<typeof setPasswordSchema>
