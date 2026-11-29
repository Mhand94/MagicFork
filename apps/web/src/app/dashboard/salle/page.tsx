import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getSalleSnapshot, getUserRestaurant } from "@/lib/salle";
import { requireUser } from "@/lib/session";

import { SalleLive } from "./salle-live";

export const metadata: Metadata = { title: "Salle" };

async function SalleContent() {
  const user = await requireUser();
  const restaurant = await getUserRestaurant(user.id);

  if (!restaurant) {
    return (
      <Card className="mx-auto max-w-lg">
        <CardHeader>
          <CardTitle>Aucun restaurant rattaché</CardTitle>
          <CardDescription>
            Votre compte n&apos;est membre d&apos;aucun restaurant. En développement, rattachez-le au
            restaurant de démonstration :
          </CardDescription>
        </CardHeader>
        <CardContent>
          <pre className="overflow-x-auto rounded-lg bg-muted p-3 font-mono text-xs">
            pnpm db:seed{"\n"}pnpm db:attach-user {user.email}
          </pre>
        </CardContent>
      </Card>
    );
  }

  // Chargement initial côté serveur, puis mises à jour en temps réel côté client.
  const snapshot = await getSalleSnapshot(restaurant.id);

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Salle · {restaurant.name}</h1>
      <SalleLive restaurantId={restaurant.id} initial={snapshot} />
    </>
  );
}

function SalleSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-label="Chargement du plan de salle…">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-10 w-72" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-32 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-80 rounded-xl" />
      </div>
    </div>
  );
}

export default function SallePage() {
  return (
    <main className="flex flex-1 flex-col bg-muted">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8">
        <Link href="/dashboard" className={buttonVariants({ variant: "ghost", className: "w-fit" })}>
          <ArrowLeftIcon aria-hidden />
          Tableau de bord
        </Link>
        <Suspense fallback={<SalleSkeleton />}>
          <SalleContent />
        </Suspense>
      </div>
    </main>
  );
}
