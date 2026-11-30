import styles from "./page-loading.module.css";

/**
 * Ce qui s'affiche pendant qu'une page charge ses données : des blocs gris à la place du contenu,
 * pour qu'on voie tout de suite que la page arrive (jamais d'écran vide).
 * `standalone` : la page n'a pas de cadre autour (plan de salle), le squelette apporte ses marges.
 */
export function PageLoading({ standalone = false }: { standalone?: boolean }) {
  return (
    <div className={styles.loading} data-standalone={standalone || undefined} role="status">
      <span className={styles.visuallyHidden}>Chargement…</span>
      <span className={styles.block} data-size="row" aria-hidden />
      <span className={styles.block} data-size="tall" aria-hidden />
      <span className={styles.block} data-size="medium" aria-hidden />
    </div>
  );
}
