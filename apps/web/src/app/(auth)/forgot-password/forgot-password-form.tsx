"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Button, Form } from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";

import { FormMessage } from "@/components/auth/form-message";
import { TextField } from "@/components/auth/text-field";
import { forgotPasswordSchema } from "@/lib/validations/auth";

import { forgotPasswordAction } from "../actions";

export function ForgotPasswordForm() {
  const [isPending, startTransition] = useTransition();
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const form = useForm({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  const onSubmit = form.handleSubmit((values) => {
    startTransition(async () => {
      const result = await forgotPasswordAction(values);
      if (result.ok) {
        setSuccessMessage(result.message ?? null);
      } else {
        form.setError("root", { message: result.error });
      }
    });
  });

  if (successMessage) {
    return (
      <FormMessage variant="success" title="Demande envoyée">
        {successMessage}
      </FormMessage>
    );
  }

  const rootError = form.formState.errors.root?.message;

  return (
    <div className={style({ display: "flex", flexDirection: "column", gap: 24 })}>
      {rootError ? (
        <FormMessage variant="error" title="Envoi impossible">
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
        <Button
          type="submit"
          variant="primary"
          size="L"
          isPending={isPending}
          styles={style({ marginTop: 8 })}
        >
          Envoyer le lien
        </Button>
      </Form>
    </div>
  );
}
