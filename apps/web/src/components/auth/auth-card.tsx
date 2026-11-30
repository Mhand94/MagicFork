import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import type { ReactNode } from "react";

/** Carte des pages d'authentification : titre, phrase d'aide, contenu, pied (liens secondaires). */
export function AuthCard({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <section
      className={style({
        display: "flex",
        flexDirection: "column",
        gap: 24,
        padding: 32,
        backgroundColor: "layer-2",
        borderRadius: "xl",
        boxShadow: "elevated",
      })}
    >
      <header className={style({ display: "flex", flexDirection: "column", gap: 4 })}>
        <h1 className={style({ font: "heading", margin: 0 })}>{title}</h1>
        <p className={style({ font: "body-sm", color: "neutral-subdued", margin: 0 })}>{description}</p>
      </header>
      {children}
      {footer ? (
        <footer
          className={style({
            display: "flex",
            justifyContent: "center",
            gap: 4,
            font: "body-sm",
            color: "neutral-subdued",
          })}
        >
          {footer}
        </footer>
      ) : null}
    </section>
  );
}
