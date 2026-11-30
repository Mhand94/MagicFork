"use client";

import { TextField as SpectrumTextField } from "@react-spectrum/s2";
import type { ReactNode } from "react";
import { type Control, Controller, type FieldPath, type FieldValues } from "react-hook-form";

type TextFieldProps<TValues extends FieldValues> = {
  control: Control<TValues>;
  name: FieldPath<TValues>;
  label: string;
  type?: "email" | "password" | "text";
  autoComplete?: string;
  description?: ReactNode;
  isDisabled?: boolean;
};

/** Champ texte Spectrum 2 relié à React Hook Form (validation Zod, message d'erreur sous le champ). */
export function TextField<TValues extends FieldValues>({
  control,
  name,
  label,
  type = "text",
  autoComplete,
  description,
  isDisabled,
}: TextFieldProps<TValues>) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <SpectrumTextField
          ref={field.ref}
          name={field.name}
          value={field.value}
          onChange={field.onChange}
          onBlur={field.onBlur}
          label={label}
          type={type}
          autoComplete={autoComplete}
          description={description}
          isDisabled={isDisabled}
          isInvalid={fieldState.invalid}
          errorMessage={fieldState.error?.message}
          validationBehavior="aria"
        />
      )}
    />
  );
}
