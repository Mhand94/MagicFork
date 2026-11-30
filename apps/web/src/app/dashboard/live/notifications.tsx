"use client";

import { Button, Dialog, DialogTrigger, Popover } from "react-aria-components";

import { BellIcon } from "@/components/dashboard/icons";
import type { SalleEvent } from "@/lib/salle-types";

import styles from "./notifications.module.css";
import { describeEvent, formatClock } from "./statuses";

/**
 * Capsule de notification : elle ne sort du bord droit que lorsqu'il y a du nouveau. Un clic montre
 * la dernière action et les deux précédentes (pas l'historique complet), avec un accès direct à la
 * table concernée. Refermer le résumé marque les actions comme vues : la capsule disparaît.
 */
export function Notifications({
  unread,
  recent,
  nameOf,
  onOpenTable,
  onRead,
}: {
  /** Nombre d'actions pas encore vues. */
  unread: number;
  /** Les trois dernières actions, de la plus récente à la plus ancienne. */
  recent: SalleEvent[];
  nameOf: (tableId: string) => string;
  onOpenTable: (tableId: string) => void;
  onRead: () => void;
}) {
  const [latest, ...previous] = recent;
  if (unread === 0 || !latest) return null;

  return (
    <div className={styles.dock}>
      <DialogTrigger
        onOpenChange={(open) => {
          if (!open) onRead();
        }}
      >
        <Button
          className={styles.capsule}
          aria-label={`${unread} nouvelle${unread > 1 ? "s" : ""} action${unread > 1 ? "s" : ""}`}
        >
          <BellIcon />
          <span className={styles.count} aria-hidden>
            {unread > 9 ? "9+" : unread}
          </span>
        </Button>
        <Popover placement="left top" offset={10} className={styles.popover}>
          <Dialog className={styles.dialog} aria-label="Dernières actions">
            {({ close }) => (
              <>
                <span className={styles.eyebrow}>Dernière action</span>
                <p className={styles.latest}>{describeEvent(latest, nameOf(latest.tableId))}</p>
                <span className={styles.time}>{formatClock(latest.createdAt)}</span>

                {previous.length > 0 ? (
                  <ul className={styles.previous}>
                    {previous.map((event) => (
                      <li key={event.id}>
                        <span className={styles.previousTime}>{formatClock(event.createdAt)}</span>
                        {describeEvent(event, nameOf(event.tableId))}
                      </li>
                    ))}
                  </ul>
                ) : null}

                <Button
                  className={styles.action}
                  onPress={() => {
                    onOpenTable(latest.tableId);
                    close();
                  }}
                >
                  Voir la table {nameOf(latest.tableId)}
                </Button>
              </>
            )}
          </Dialog>
        </Popover>
      </DialogTrigger>
    </div>
  );
}
