import "server-only";

import nodemailer from "nodemailer";

import { env } from "@/lib/env";

const isLocalSmtp = ["127.0.0.1", "localhost", "::1"].includes(env.SMTP_HOST);

const transporter = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: env.SMTP_SECURE,
  // En production, on exige STARTTLS si la connexion n'est pas déjà chiffrée
  // (sauf vers un serveur SMTP local de test comme Mailpit).
  requireTLS: env.NODE_ENV === "production" && !env.SMTP_SECURE && !isLocalSmtp,
  auth: env.SMTP_USER && env.SMTP_PASSWORD ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
});

type EmailContent = {
  subject: string;
  text: string;
  html: string;
};

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function layout(title: string, body: string) {
  return `<!doctype html>
<html lang="fr">
  <body style="margin:0;padding:24px;background:#f7f7f8;font-family:Inter,Arial,sans-serif;color:#121217">
    <table role="presentation" width="100%" style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:8px;padding:32px">
      <tr><td>
        <h1 style="font-size:20px;line-height:28px;margin:0 0 16px">${escapeHtml(title)}</h1>
        ${body}
        <p style="font-size:12px;line-height:16px;color:#6c6c89;margin:24px 0 0">
          Si vous n'êtes pas à l'origine de cette demande, ignorez simplement cet e-mail.
        </p>
      </td></tr>
    </table>
  </body>
</html>`;
}

function actionEmail(options: {
  subject: string;
  intro: string;
  cta: string;
  url: string;
  expiry: string;
}): EmailContent {
  const url = escapeHtml(options.url);
  return {
    subject: options.subject,
    text: `${options.intro}\n\n${options.url}\n\n${options.expiry}`,
    html: layout(
      options.subject,
      `<p style="font-size:14px;line-height:20px;margin:0 0 24px">${escapeHtml(options.intro)}</p>
       <a href="${url}" style="display:inline-block;background:#7047eb;color:#ffffff;text-decoration:none;font-weight:500;font-size:14px;padding:10px 16px;border-radius:8px">${escapeHtml(options.cta)}</a>
       <p style="font-size:12px;line-height:16px;color:#6c6c89;margin:24px 0 0">${escapeHtml(options.expiry)}</p>`,
    ),
  };
}

export const emailTemplates = {
  verifyEmail: (url: string) =>
    actionEmail({
      subject: "Confirmez votre adresse e-mail",
      intro: "Bienvenue ! Cliquez sur le bouton ci-dessous pour confirmer votre adresse e-mail.",
      cta: "Confirmer mon adresse",
      url,
      expiry: "Ce lien est valable 1 heure.",
    }),

  resetPassword: (url: string) =>
    actionEmail({
      subject: "Réinitialisez votre mot de passe",
      intro:
        "Vous avez demandé à réinitialiser votre mot de passe. Cliquez sur le bouton ci-dessous pour en choisir un nouveau.",
      cta: "Choisir un nouveau mot de passe",
      url,
      expiry: "Ce lien est valable 1 heure et ne peut être utilisé qu'une seule fois.",
    }),

  existingAccount: (loginUrl: string, resetUrl: string): EmailContent => ({
    subject: "Tentative d'inscription avec votre adresse",
    text:
      "Quelqu'un a essayé de créer un compte avec votre adresse e-mail, mais vous avez déjà un compte.\n\n" +
      `Se connecter : ${loginUrl}\nMot de passe oublié : ${resetUrl}`,
    html: layout(
      "Tentative d'inscription avec votre adresse",
      `<p style="font-size:14px;line-height:20px;margin:0 0 16px">Quelqu'un a essayé de créer un compte avec votre adresse e-mail, mais vous avez déjà un compte.</p>
       <p style="font-size:14px;line-height:20px;margin:0"><a href="${escapeHtml(loginUrl)}" style="color:#7047eb">Se connecter</a> · <a href="${escapeHtml(resetUrl)}" style="color:#7047eb">Mot de passe oublié</a></p>`,
    ),
  }),

  passwordChanged: (): EmailContent => ({
    subject: "Votre mot de passe a été modifié",
    text: "Le mot de passe de votre compte vient d'être modifié. Toutes vos sessions ont été déconnectées.",
    html: layout(
      "Votre mot de passe a été modifié",
      `<p style="font-size:14px;line-height:20px;margin:0">Le mot de passe de votre compte vient d'être modifié. Toutes vos sessions ont été déconnectées.</p>`,
    ),
  }),
};

export async function sendEmail(to: string, content: EmailContent) {
  try {
    await transporter.sendMail({
      from: env.EMAIL_FROM,
      to,
      subject: content.subject,
      text: content.text,
      html: content.html,
    });
  } catch (error) {
    // On journalise sans exposer l'adresse du destinataire.
    console.error("[email] Échec de l'envoi :", error instanceof Error ? error.message : error);
  }
}
