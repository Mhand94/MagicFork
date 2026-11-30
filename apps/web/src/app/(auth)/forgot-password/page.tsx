import type { Metadata } from "next";

import { AuthCard } from "@/components/auth/auth-card";
import { Link } from "@/components/s2";

import { ForgotPasswordForm } from "./forgot-password-form";

export const metadata: Metadata = { title: "Mot de passe oublié" };

export default function ForgotPasswordPage() {
  return (
    <AuthCard
      title="Mot de passe oublié"
      description="Indiquez votre adresse e-mail : nous vous enverrons un lien de réinitialisation."
      footer={<Link href="/login">Retour à la connexion</Link>}
    >
      <ForgotPasswordForm />
    </AuthCard>
  );
}
