import { headers } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";

import { auth } from "@/lib/auth";

/**
 * Lien reçu par e-mail après l'inscription : /auth/confirm?token=…
 * Vérifie le jeton (signé et à durée limitée) puis connecte l'utilisateur
 * (autoSignInAfterVerification) et le redirige vers le tableau de bord.
 */
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");
  const invalidLink = new URL("/login?info=lien-invalide", request.url);

  if (!token || token.length > 2048) {
    return NextResponse.redirect(invalidLink);
  }

  try {
    await auth.api.verifyEmail({ query: { token }, headers: await headers() });
  } catch {
    return NextResponse.redirect(invalidLink);
  }

  return NextResponse.redirect(new URL("/dashboard", request.url));
}
