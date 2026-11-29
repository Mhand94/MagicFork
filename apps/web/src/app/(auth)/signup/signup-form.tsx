"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";

import { FormMessage } from "@/components/auth/form-message";
import { TextField } from "@/components/auth/text-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { PASSWORD_MIN_LENGTH, signupSchema } from "@/lib/validations/auth";

import { signupAction } from "../actions";

export function SignupForm() {
  const [isPending, startTransition] = useTransition();
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const form = useForm({
    resolver: zodResolver(signupSchema),
    defaultValues: { email: "", password: "", confirmPassword: "" },
  });

  const onSubmit = form.handleSubmit((values) => {
    startTransition(async () => {
      const result = await signupAction(values);
      if (result.ok) {
        setSuccessMessage(result.message ?? null);
        form.reset();
      } else {
        form.setError("root", { message: result.error });
      }
    });
  });

  if (successMessage) {
    return <FormMessage variant="success">{successMessage}</FormMessage>;
  }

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
          autoComplete="new-password"
          description={`${PASSWORD_MIN_LENGTH} caractères minimum.`}
        />
        <TextField
          control={form.control}
          name="confirmPassword"
          label="Confirmer le mot de passe"
          type="password"
          autoComplete="new-password"
        />
      </FieldGroup>
      <Button type="submit" size="lg" className="w-full" disabled={isPending}>
        {isPending ? "Création du compte…" : "Créer mon compte"}
      </Button>
    </form>
  );
}
