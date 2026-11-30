"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Button, Form, Link } from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useTransition } from "react";
import { useForm } from "react-hook-form";

import { FormMessage } from "@/components/auth/form-message";
import { TextField } from "@/components/auth/text-field";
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
    <div className={style({ display: "flex", flexDirection: "column", gap: 24 })}>
      {rootError ? (
        <FormMessage variant="error" title="Connexion impossible">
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
          autoComplete="current-password"
        />
        <Button
          type="submit"
          variant="primary"
          size="L"
          isPending={isPending}
          styles={style({ marginTop: 8 })}
        >
          Se connecter
        </Button>
      </Form>
      <Link href="/forgot-password" variant="secondary" styles={style({ alignSelf: "center" })}>
        Mot de passe oublié ?
      </Link>
    </div>
  );
}
