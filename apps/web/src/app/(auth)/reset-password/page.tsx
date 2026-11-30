import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import type { Metadata } from "next";
import { Suspense } from "react";

import { AuthCard } from "@/components/auth/auth-card";
import { FormMessage } from "@/components/auth/form-message";
import { Link, ProgressCircle } from "@/components/s2";

import { ResetPasswordForm } from "./reset-password-form";

export const metadata: Metadata = {
  title: "Nouveau mot de passe",
  // Le jeton figure dans l'URL : on n'envoie jamais l'adresse de cette page à un autre site.
  referrer: "no-referrer",
};

async function ResetPasswordContent({
  searchParams,
}: {
  searchParams: PageProps<"/reset-password">["searchParams"];
}) {
  const { token, error } = await searchParams;

  if (error || typeof token !== "string" || token.length === 0) {
    return (
      <div className={style({ display: "flex", flexDirection: "column", alignItems: "center", gap: 16 })}>
        <FormMessage variant="error" title="Lien expiré">
          Ce lien de réinitialisation est invalide ou a expiré. Faites une nouvelle demande.
        </FormMessage>
        <Link href="/forgot-password">Demander un nouveau lien</Link>
      </div>
    );
  }

  return <ResetPasswordForm token={token} />;
}

export default function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  return (
    <AuthCard
      title="Nouveau mot de passe"
      description="Choisissez un nouveau mot de passe pour votre compte."
      footer={<Link href="/login">Retour à la connexion</Link>}
    >
      <Suspense
        fallback={
          <ProgressCircle isIndeterminate aria-label="Chargement…" styles={style({ alignSelf: "center" })} />
        }
      >
        <ResetPasswordContent searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}
