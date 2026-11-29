import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getCurrentSession } from "@/lib/session";

// Le proxy (src/proxy.ts) redirige déjà « / » ; cette page sert de filet de sécurité.
async function HomeRedirect(): Promise<null> {
  const session = await getCurrentSession();
  redirect(session ? "/dashboard" : "/login");
}

export default function HomePage() {
  return (
    <Suspense fallback={null}>
      <HomeRedirect />
    </Suspense>
  );
}
