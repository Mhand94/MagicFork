import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import type { ReactNode } from "react";

/** En-tête de page du tableau de bord : titre, contexte, et actions de la page à droite. */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header
      className={style({
        position: "sticky",
        top: 0,
        zIndex: 1,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 24,
        rowGap: 12,
        paddingX: { default: 16, lg: 32 },
        paddingTop: 24,
        paddingBottom: 16,
        backgroundColor: "layer-2",
      })}
    >
      <div className={style({ display: "flex", flexDirection: "column", gap: 4, minWidth: 0, flexGrow: 1 })}>
        <h1 className={style({ font: "heading-lg", margin: 0 })}>{title}</h1>
        {description ? (
          <p className={style({ font: "body-sm", color: "neutral-subdued", margin: 0 })}>{description}</p>
        ) : null}
      </div>
      {actions ? (
        <div className={style({ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 24 })}>
          {actions}
        </div>
      ) : null}
    </header>
  );
}

/** Zone de contenu d'une page : mêmes marges latérales que l'en-tête. */
export const pageBody = style({
  display: "flex",
  flexDirection: "column",
  gap: 32,
  paddingX: { default: 16, lg: 32 },
  paddingBottom: 32,
});
