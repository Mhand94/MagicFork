"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useForm } from "react-hook-form";

import { FormMessage } from "@/components/auth/form-message";
import { TextField } from "@/components/auth/text-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { PASSWORD_MIN_LENGTH, resetPasswordSchema } from "@/lib/validations/auth";

import { resetPasswordAction } from "../actions";

export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const form = useForm({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { token, password: "", confirmPassword: "" },
  });

  const onSubmit = form.handleSubmit((values) => {
    startTransition(async () => {
      const result = await resetPasswordAction(values);
      if (result.ok) {
        router.replace("/login?info=mot-de-passe-modifie");
      } else {
        form.setError("root", { message: result.error });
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
          name="password"
          label="Nouveau mot de passe"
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
        {isPending ? "Enregistrement…" : "Enregistrer le mot de passe"}
      </Button>
    </form>
  );
}
