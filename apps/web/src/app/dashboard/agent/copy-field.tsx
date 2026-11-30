"use client";

import { useState } from "react";

import styles from "./agent.module.css";

/** Une valeur à recopier ailleurs (adresse de webhook) : affichée en entier au survol, copiée d'un clic. */
export function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Presse-papiers refusé par le navigateur : la valeur reste lisible et sélectionnable.
    }
  };

  return (
    <span className={styles.copy}>
      <span className={styles.copyLabel}>{label}</span>
      <span className={styles.copyValue} title={value}>
        {value}
      </span>
      <button
        type="button"
        className={`${styles.button} ${styles.buttonSmall}`}
        aria-label={`Copier l'adresse « ${label} »`}
        onClick={() => void copy()}
      >
        <span aria-live="polite">{copied ? "Copié" : "Copier"}</span>
      </button>
    </span>
  );
}
