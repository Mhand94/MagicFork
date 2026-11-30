import type { Metadata } from "next";
import { Suspense } from "react";

import { AuthCard } from "@/components/auth/auth-card";
import { FormMessage } from "@/components/auth/form-message";
import { Link } from "@/components/s2";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Connexion" };

const NOTICES = {
  "mot-de-passe-modifie": {
    variant: "success",
    title: "Mot de passe modifié",
    text: "Vous pouvez maintenant vous connecter avec votre nouveau mot de passe.",
  },
  "lien-invalide": {
    variant: "error",
    title: "Lien expiré",
    text: "Ce lien de confirmation est invalide ou a expiré. Connectez-vous pour en recevoir un nouveau.",
  },
} as const;

async function LoginNotice({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { info } = await searchParams;
  const notice = typeof info === "string" && info in NOTICES ? NOTICES[info as keyof typeof NOTICES] : null;

  return notice ? (
    <FormMessage variant={notice.variant} title={notice.title}>
      {notice.text}
    </FormMessage>
  ) : null;
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <AuthCard
      title="Connexion"
      description="Accédez à votre espace restaurant."
      footer={
        <>
          Pas encore de compte ? <Link href="/signup">Créer un compte</Link>
        </>
      }
    >
      <Suspense fallback={null}>
        <LoginNotice searchParams={searchParams} />
      </Suspense>
      <LoginForm />
    </AuthCard>
  );
}
