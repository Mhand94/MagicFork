import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { FormMessage } from "@/components/auth/form-message";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Connexion" };

const NOTICES = {
  "mot-de-passe-modifie": {
    variant: "success",
    text: "Votre mot de passe a été modifié. Vous pouvez maintenant vous connecter.",
  },
  "lien-invalide": {
    variant: "error",
    text: "Ce lien de confirmation est invalide ou a expiré. Connectez-vous pour en recevoir un nouveau.",
  },
} as const;

async function LoginNotice({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { info } = await searchParams;
  const notice = typeof info === "string" && info in NOTICES ? NOTICES[info as keyof typeof NOTICES] : null;

  return notice ? <FormMessage variant={notice.variant}>{notice.text}</FormMessage> : null;
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Connexion</CardTitle>
        <CardDescription>Accédez à votre espace restaurant.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Suspense fallback={null}>
          <LoginNotice searchParams={searchParams} />
        </Suspense>
        <LoginForm />
      </CardContent>
      <CardFooter className="justify-center text-sm text-muted-foreground">
        Pas encore de compte ?&nbsp;
        <Link href="/signup" className="font-medium text-primary underline-offset-4 hover:underline">
          Créer un compte
        </Link>
      </CardFooter>
    </Card>
  );
}
