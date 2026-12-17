import { z } from 'zod';
import { ROLE_IDS } from './roles.ts';

import { PASSWORD_MIN } from './constants.ts';
export { PASSWORD_MIN };

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email({ message: 'Enter a valid work email.' }));

const newPassword = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`)
  .max(200, 'Use at most 200 characters.');

const personName = z
  .string()
  .trim()
  .min(2, 'Enter the full name.')
  .max(80, 'Keep the name under 80 characters.')
  .regex(/^[^<>{}$]+$/, 'Use letters, spaces and simple punctuation only.');

export const roleSchema = z.enum(ROLE_IDS as [string, ...string[]]);

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password.').max(200),
});

export const setupSchema = z
  .object({
    setupToken: z.string().min(1, 'Enter the setup code.').max(200),
    name: personName,
    email,
    password: newPassword,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'The passwords don’t match.' });

export const firstLoginSchema = z
  .object({
    email,
    tempPassword: z.string().min(1, 'Enter the temporary password a founder gave you.').max(200),
    password: newPassword,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'The passwords don’t match.' })
  .refine((v) => v.password !== v.tempPassword, {
    path: ['password'],
    message: 'Choose a password that is different from the temporary one.',
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password.').max(200),
    password: newPassword,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'The passwords don’t match.' })
  .refine((v) => v.password !== v.currentPassword, {
    path: ['password'],
    message: 'Choose a password that is different from the current one.',
  });

export const createPersonSchema = z.object({
  name: personName,
  email,
  role: roleSchema,
});

export const updatePersonSchema = z
  .object({ name: personName.optional(), role: roleSchema.optional() })
  .refine((v) => v.name !== undefined || v.role !== undefined, { message: 'Nothing to change.' });

export const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id.');

export type LoginInput = z.infer<typeof loginSchema>;
export type SetupInput = z.infer<typeof setupSchema>;
export type FirstLoginInput = z.infer<typeof firstLoginSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type CreatePersonInput = z.infer<typeof createPersonSchema>;
export type UpdatePersonInput = z.infer<typeof updatePersonSchema>;
