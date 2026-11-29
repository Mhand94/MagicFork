import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { FormMessage } from "@/components/auth/form-message";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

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
      <div className="flex flex-col gap-4">
        <FormMessage variant="error">
          Ce lien de réinitialisation est invalide ou a expiré. Faites une nouvelle demande.
        </FormMessage>
        <Link
          href="/forgot-password"
          className="self-center text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          Demander un nouveau lien
        </Link>
      </div>
    );
  }

  return <ResetPasswordForm token={token} />;
}

export default function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Nouveau mot de passe</CardTitle>
        <CardDescription>Choisissez un nouveau mot de passe pour votre compte.</CardDescription>
      </CardHeader>
      <CardContent>
        <Suspense fallback={<p className="text-sm text-muted-foreground">Chargement…</p>}>
          <ResetPasswordContent searchParams={searchParams} />
        </Suspense>
      </CardContent>
      <CardFooter className="justify-center text-sm">
        <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
          Retour à la connexion
        </Link>
      </CardFooter>
    </Card>
  );
}
