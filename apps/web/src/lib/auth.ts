import "server-only";

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { after } from "next/server";

import { db } from "@/db";
import * as schema from "@/db/schema";
import { emailTemplates, sendEmail } from "@/lib/email";
import { env } from "@/lib/env";

const ONE_HOUR = 60 * 60;
const ONE_DAY = 24 * ONE_HOUR;

/**
 * Envoie l'e-mail après la réponse : le temps de réponse ne dépend pas de l'existence du compte
 * (protection contre l'énumération des adresses par mesure du temps).
 */
function sendInBackground(to: string, content: Parameters<typeof sendEmail>[1]) {
  after(() => sendEmail(to, content));
}

export const auth = betterAuth({
  appName: "Restaurant SaaS",
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [env.BETTER_AUTH_URL],

  database: drizzleAdapter(db, { provider: "pg", schema }),

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    requireEmailVerification: true,
    autoSignIn: false,
    revokeSessionsOnPasswordReset: true,
    resetPasswordTokenExpiresIn: ONE_HOUR,
    sendResetPassword: async ({ user, url }) => {
      sendInBackground(user.email, emailTemplates.resetPassword(url));
    },
    onPasswordReset: async ({ user }) => {
      sendInBackground(user.email, emailTemplates.passwordChanged());
    },
    onExistingUserSignUp: async ({ user }) => {
      sendInBackground(
        user.email,
        emailTemplates.existingAccount(
          `${env.BETTER_AUTH_URL}/login`,
          `${env.BETTER_AUTH_URL}/forgot-password`,
        ),
      );
    },
  },

  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    expiresIn: ONE_HOUR,
    sendVerificationEmail: async ({ user, token }) => {
      // Le lien pointe vers notre route /auth/confirm, qui vérifie le jeton côté serveur.
      const confirmUrl = new URL("/auth/confirm", env.BETTER_AUTH_URL);
      confirmUrl.searchParams.set("token", token);
      sendInBackground(user.email, emailTemplates.verifyEmail(confirmUrl.toString()));
    },
  },

  session: {
    expiresIn: 7 * ONE_DAY,
    updateAge: ONE_DAY,
    freshAge: 10 * 60,
  },

  // S'applique aux appels HTTP vers /api/auth/*.
  // Les Server Actions ont leur propre limiteur (src/lib/rate-limit.ts).
  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: ONE_HOUR, max: 10 },
      "/request-password-reset": { window: 15 * 60, max: 3 },
      "/reset-password": { window: 15 * 60, max: 10 },
      "/send-verification-email": { window: 15 * 60, max: 3 },
    },
  },

  advanced: {
    useSecureCookies: env.NODE_ENV === "production",
    ipAddress: {
      ipAddressHeaders: ["x-forwarded-for", "x-real-ip"],
    },
  },

  telemetry: { enabled: false },

  // nextCookies doit rester le dernier plugin : il pose les cookies depuis les Server Actions.
  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
