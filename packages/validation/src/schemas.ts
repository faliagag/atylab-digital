import { z } from 'zod';
import { isValidRut } from './rut';
import { checkPassword } from './password';

export const rutSchema = z.string().trim().refine(isValidRut, { message: 'RUT inválido' });

export const emailSchema = z.string().trim().toLowerCase().email('Correo electrónico inválido');

export const passwordSchema = z.string().superRefine((value, ctx) => {
  const result = checkPassword(value);
  for (const error of result.errors) ctx.addIssue({ code: 'custom', message: error });
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Ingrese su contraseña'),
});

export const mfaCodeSchema = z.object({
  code: z.string().regex(/^\d{6}$/, 'El código debe tener 6 dígitos'),
});

export type LoginInput = z.infer<typeof loginSchema>;
