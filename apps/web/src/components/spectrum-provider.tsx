"use client";

import { Provider, ToastContainer } from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

/**
 * Racine Spectrum 2 : rend l'élément <html> (thème sombre uniquement, langue française) et
 * branche les liens Spectrum sur le routeur de Next.js.
 */
export function SpectrumProvider({ className, children }: { className: string; children: ReactNode }) {
  const router = useRouter();

  return (
    <Provider
      elementType="html"
      locale="fr-FR"
      colorScheme="dark"
      background="base"
      router={{ navigate: (path) => router.push(path) }}
      UNSAFE_className={className}
    >
      <body className={style({ margin: 0, minHeight: "[100dvh]", display: "flex", flexDirection: "column" })}>
        {children}
        <ToastContainer placement="top" />
      </body>
    </Provider>
  );
}
