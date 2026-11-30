import type { Metadata } from "next";

import { AuthCard } from "@/components/auth/auth-card";
import { Link } from "@/components/s2";

import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "Créer un compte" };

export default function SignupPage() {
  return (
    <AuthCard
      title="Créer un compte"
      description="Quelques secondes suffisent pour commencer."
      footer={
        <>
          Déjà un compte ? <Link href="/login">Se connecter</Link>
        </>
      }
    >
      <SignupForm />
    </AuthCard>
  );
}
