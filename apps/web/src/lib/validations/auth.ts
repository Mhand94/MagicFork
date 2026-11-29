import { z } from "zod";

/**
 * Schémas partagés : utilisés côté client (React Hook Form) ET côté serveur (Server Actions).
 */

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

const email = z
  .string({ error: "Adresse e-mail requise." })
  .trim()
  .toLowerCase()
  .min(1, "Adresse e-mail requise.")
  .max(254, "Adresse e-mail trop longue.")
  .pipe(z.email({ error: "Adresse e-mail invalide." }));

const newPassword = z
  .string({ error: "Mot de passe requis." })
  .min(PASSWORD_MIN_LENGTH, `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères.`)
  .max(PASSWORD_MAX_LENGTH, `Le mot de passe doit contenir au plus ${PASSWORD_MAX_LENGTH} caractères.`);

const passwordConfirmation = z
  .string({ error: "Confirmez le mot de passe." })
  .min(1, "Confirmez le mot de passe.");

const passwordsMatch = (data: { password: string; confirmPassword: string }) =>
  data.password === data.confirmPassword;

const passwordsMismatch = {
  error: "Les mots de passe ne correspondent pas.",
  path: ["confirmPassword"],
};

export const loginSchema = z.object({
  email,
  password: z
    .string({ error: "Mot de passe requis." })
    .min(1, "Mot de passe requis.")
    .max(PASSWORD_MAX_LENGTH, "Mot de passe invalide."),
});

export const signupSchema = z
  .object({ email, password: newPassword, confirmPassword: passwordConfirmation })
  .refine(passwordsMatch, passwordsMismatch);

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z
  .object({
    token: z.string().min(1, "Lien invalide.").max(512, "Lien invalide."),
    password: newPassword,
    confirmPassword: passwordConfirmation,
  })
  .refine(passwordsMatch, passwordsMismatch);

export type LoginInput = z.input<typeof loginSchema>;
export type SignupInput = z.input<typeof signupSchema>;
export type ForgotPasswordInput = z.input<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.input<typeof resetPasswordSchema>;

/** Résultat renvoyé par les Server Actions aux formulaires. */
export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };
