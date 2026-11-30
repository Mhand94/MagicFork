import type { ReactNode } from "react";

import { Content, Heading, InlineAlert } from "@/components/s2";

type FormMessageProps = {
  variant: "error" | "success";
  title: string;
  children: ReactNode;
};

/** Message global d'un formulaire (alerte Spectrum, annoncée aux lecteurs d'écran). */
export function FormMessage({ variant, title, children }: FormMessageProps) {
  return (
    <InlineAlert variant={variant === "error" ? "negative" : "positive"}>
      <Heading>{title}</Heading>
      <Content>{children}</Content>
    </InlineAlert>
  );
}
