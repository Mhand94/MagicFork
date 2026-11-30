"use client";

import { useEffect } from "react";

import styles from "./pages.module.css";

/**
 * Affiché à la place d'une page du tableau de bord qui n'a pas pu se charger (base injoignable,
 * erreur inattendue). La barre latérale reste en place : on peut réessayer ou aller ailleurs.
 */
export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className={styles.page}>
      <div className={styles.empty} role="alert">
        <h1 className={styles.emptyTitle}>Cette page n&apos;a pas pu s&apos;afficher</h1>
        <p className={styles.muted}>
          Le serveur n&apos;a pas répondu à temps. Vos données ne sont pas touchées : réessayez dans un
          instant.
        </p>
        <button type="button" className={`${styles.button} ${styles.buttonPrimary}`} onClick={reset}>
          Réessayer
        </button>
        {error.digest ? <p className={styles.muted}>Référence de l&apos;erreur : {error.digest}</p> : null}
      </div>
    </div>
  );
}
