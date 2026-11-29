"use server";

import { isAPIError } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  type ActionResult,
  forgotPasswordSchema,
  type ForgotPasswordInput,
  loginSchema,
  type LoginInput,
  resetPasswordSchema,
  type ResetPasswordInput,
  signupSchema,
  type SignupInput,
} from "@/lib/validations/auth";

const MESSAGES = {
  generic: "Une erreur est survenue. Veuillez réessayer.",
  invalidForm: "Le formulaire contient des erreurs.",
  rateLimited: "Trop de tentatives. Veuillez patienter quelques minutes avant de réessayer.",
  invalidCredentials: "E-mail ou mot de passe incorrect.",
  emailNotVerified:
    "Votre adresse e-mail n'est pas encore confirmée. Un nouveau lien de confirmation vient de vous être envoyé.",
  signupDone:
    "Si cette adresse peut être utilisée, vous allez recevoir un e-mail de confirmation. Pensez à vérifier vos indésirables.",
  forgotDone: "Si un compte est associé à cette adresse, vous allez recevoir un lien de réinitialisation.",
  invalidResetLink: "Ce lien de réinitialisation est invalide ou a expiré. Faites une nouvelle demande.",
  resetDone: "Votre mot de passe a été modifié. Vous pouvez maintenant vous connecter.",
} as const;

function logUnexpected(action: string, error: unknown) {
  // Jamais d'e-mail ni de mot de passe dans les journaux.
  console.error(`[auth:${action}]`, isAPIError(error) ? error.status : error);
}

export async function loginAction(input: LoginInput): Promise<ActionResult> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: MESSAGES.invalidCredentials };

  if (!(await checkRateLimit("login", parsed.data.email))) {
    return { ok: false, error: MESSAGES.rateLimited };
  }

  try {
    await auth.api.signInEmail({
      body: { email: parsed.data.email, password: parsed.data.password, rememberMe: true },
      headers: await headers(),
    });
  } catch (error) {
    // Ce code n'est renvoyé qu'après vérification du mot de passe : il ne permet pas d'énumérer les comptes.
    if (isAPIError(error) && error.body?.code === "EMAIL_NOT_VERIFIED") {
      return { ok: false, error: MESSAGES.emailNotVerified };
    }
    if (isAPIError(error) && error.statusCode < 500) {
      return { ok: false, error: MESSAGES.invalidCredentials };
    }
    logUnexpected("login", error);
    return { ok: false, error: MESSAGES.generic };
  }

  redirect("/dashboard");
}

export async function signupAction(input: SignupInput): Promise<ActionResult> {
  const parsed = signupSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: MESSAGES.invalidForm };

  if (!(await checkRateLimit("signup", parsed.data.email))) {
    return { ok: false, error: MESSAGES.rateLimited };
  }

  try {
    // Better Auth renvoie la même réponse que l'adresse existe ou non (requireEmailVerification).
    await auth.api.signUpEmail({
      body: {
        name: "",
        email: parsed.data.email,
        password: parsed.data.password,
        callbackURL: "/auth/confirm",
      },
      headers: await headers(),
    });
  } catch (error) {
    // Toute erreur « métier » reçoit le même message de succès : rien ne révèle si l'adresse existe.
    if (!isAPIError(error) || error.statusCode >= 500) {
      logUnexpected("signup", error);
      return { ok: false, error: MESSAGES.generic };
    }
  }

  return { ok: true, message: MESSAGES.signupDone };
}

export async function forgotPasswordAction(input: ForgotPasswordInput): Promise<ActionResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: MESSAGES.invalidForm };

  if (!(await checkRateLimit("forgotPassword", parsed.data.email))) {
    return { ok: false, error: MESSAGES.rateLimited };
  }

  try {
    await auth.api.requestPasswordReset({
      body: { email: parsed.data.email, redirectTo: "/reset-password" },
      headers: await headers(),
    });
  } catch (error) {
    if (!isAPIError(error) || error.statusCode >= 500) {
      logUnexpected("forgot-password", error);
      return { ok: false, error: MESSAGES.generic };
    }
  }

  return { ok: true, message: MESSAGES.forgotDone };
}

export async function resetPasswordAction(input: ResetPasswordInput): Promise<ActionResult> {
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: MESSAGES.invalidForm };

  if (!(await checkRateLimit("resetPassword", parsed.data.token))) {
    return { ok: false, error: MESSAGES.rateLimited };
  }

  try {
    await auth.api.resetPassword({
      body: { token: parsed.data.token, newPassword: parsed.data.password },
      headers: await headers(),
    });
  } catch (error) {
    if (isAPIError(error) && error.statusCode < 500) {
      return { ok: false, error: MESSAGES.invalidResetLink };
    }
    logUnexpected("reset-password", error);
    return { ok: false, error: MESSAGES.generic };
  }

  return { ok: true, message: MESSAGES.resetDone };
}

export async function signOutAction() {
  try {
    await auth.api.signOut({ headers: await headers() });
  } catch (error) {
    logUnexpected("sign-out", error);
  }

  redirect("/login");
}
