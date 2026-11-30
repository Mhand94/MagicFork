"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Button, Form } from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";

import { FormMessage } from "@/components/auth/form-message";
import { TextField } from "@/components/auth/text-field";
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
    return (
      <FormMessage variant="success" title="Vérifiez votre boîte mail">
        {successMessage}
      </FormMessage>
    );
  }

  const rootError = form.formState.errors.root?.message;

  return (
    <div className={style({ display: "flex", flexDirection: "column", gap: 24 })}>
      {rootError ? (
        <FormMessage variant="error" title="Création du compte impossible">
          {rootError}
        </FormMessage>
      ) : null}
      <Form onSubmit={onSubmit} validationBehavior="aria">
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
        <Button
          type="submit"
          variant="primary"
          size="L"
          isPending={isPending}
          styles={style({ marginTop: 8 })}
        >
          Créer mon compte
        </Button>
      </Form>
    </div>
  );
}
