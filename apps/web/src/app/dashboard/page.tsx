import { LayoutGridIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { signOutAction } from "@/app/(auth)/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Tableau de bord" };

async function DashboardCard() {
  // Vérification de la session en base : redirige vers /login si elle est absente ou expirée.
  const user = await requireUser();

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-2xl">Hello World 👋</CardTitle>
        <CardDescription>
          Connecté en tant que <span className="font-medium text-foreground">{user.email}</span>
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">Bienvenue sur votre espace.</p>
        <Link href="/dashboard/salle" className={buttonVariants({ size: "lg", className: "w-full" })}>
          <LayoutGridIcon aria-hidden />
          Salle
        </Link>
      </CardContent>
      <CardFooter>
        <form action={signOutAction} className="w-full">
          <Button type="submit" variant="outline" size="lg" className="w-full">
            Se déconnecter
          </Button>
        </form>
      </CardFooter>
    </Card>
  );
}

function DashboardSkeleton() {
  return (
    <div className="h-56 animate-pulse rounded-xl bg-card ring-1 ring-border" aria-label="Chargement…" />
  );
}

export default function DashboardPage() {
  return (
    <main className="flex flex-1 items-center justify-center bg-muted px-4 py-12">
      <div className="w-full max-w-md">
        <Suspense fallback={<DashboardSkeleton />}>
          <DashboardCard />
        </Suspense>
      </div>
    </main>
  );
}
