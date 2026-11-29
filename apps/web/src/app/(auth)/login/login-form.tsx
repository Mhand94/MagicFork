"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useTransition } from "react";
import { useForm } from "react-hook-form";

import { FormMessage } from "@/components/auth/form-message";
import { TextField } from "@/components/auth/text-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { loginSchema } from "@/lib/validations/auth";

import { loginAction } from "../actions";

export function LoginForm() {
  const [isPending, startTransition] = useTransition();
  const form = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = form.handleSubmit((values) => {
    startTransition(async () => {
      const result = await loginAction(values);
      // En cas de succès, l'action redirige vers /dashboard.
      if (result && !result.ok) {
        form.setError("root", { message: result.error });
        form.resetField("password");
      }
    });
  });

  const rootError = form.formState.errors.root?.message;

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
      {rootError ? <FormMessage variant="error">{rootError}</FormMessage> : null}
      <FieldGroup>
        <TextField
          control={form.control}
          name="email"
          label="Adresse e-mail"
          type="email"
          autoComplete="email"
        />
        <TextField
          control={form.control}
          name="password"
          label="Mot de passe"
          type="password"
          autoComplete="current-password"
        />
      </FieldGroup>
      <div className="flex flex-col gap-3">
        <Button type="submit" size="lg" className="w-full" disabled={isPending}>
          {isPending ? "Connexion…" : "Se connecter"}
        </Button>
        <Link
          href="/forgot-password"
          className="self-center text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          Mot de passe oublié ?
        </Link>
      </div>
    </form>
  );
}
