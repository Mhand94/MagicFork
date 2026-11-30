"use client";

import {
  type CSSProperties,
  type FormEvent,
  type PointerEvent,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";

import Link from "next/link";

import { type FloorPlan, planBounds } from "@/lib/floor-plan";
import { SERVER_COLORS, SERVER_NAME_MAX, type Server } from "@/lib/server-types";

import shared from "../pages.module.css";
import { assignTablesAction, createServerAction, deleteServerAction, updateServerAction } from "./actions";
import styles from "./serveurs.module.css";

export type BoardTable = {
  id: string;
  name: string;
  seats: number | null;
  serverId: string | null;
  /** Des clients sont à cette table en ce moment (au chargement de la page). */
  occupied: boolean;
};

/** « Pinceau » sans serveur : sert à retirer des tables d'un carré. */
const NONE = "none";
/** En dessous de cette distance, un geste est un clic et non un rectangle de sélection. */
const DRAG_THRESHOLD = 6;

type Box = { left: number; top: number; width: number; height: number };

const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

/**
 * L'onglet « Serveurs » : l'équipe à gauche, le plan de salle à droite. On choisit un serveur, puis
 * on touche ses tables une à une, ou on trace un rectangle pour lui donner tout un carré d'un coup.
 * Une table n'a qu'un serveur : la donner à quelqu'un la retire du carré précédent.
 */
export function ServersBoard({
  initialServers,
  tables,
  plan,
}: {
  initialServers: Server[];
  tables: BoardTable[];
  plan: FloorPlan | null;
}) {
  const [servers, setServers] = useState(initialServers);
  const [owners, setOwners] = useState(() => new Map(tables.map((table) => [table.id, table.serverId])));
  const [activeId, setActiveId] = useState<string>(initialServers[0]?.id ?? NONE);
  const [editingId, setEditingId] = useState<string | null>(null);
  /** Serveur dont le retrait attend une confirmation. */
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [lasso, setLasso] = useState<Box | null>(null);
  const [pending, startTransition] = useTransition();
  const planRef = useRef<HTMLDivElement>(null);
  /** Un rectangle vient d'être tracé : le clic qui suit le relâchement ne doit pas basculer une table. */
  const justDragged = useRef(false);

  const byId = useMemo(() => new Map(servers.map((server) => [server.id, server])), [servers]);
  const active = byId.get(activeId) ?? null;
  const placed = useMemo(() => {
    const known = new Set(tables.map((table) => table.id));
    return (plan?.tables ?? []).filter((placement) => known.has(placement.id));
  }, [plan, tables]);
  const placedIds = useMemo(() => new Set(placed.map((placement) => placement.id)), [placed]);
  const unplaced = tables.filter((table) => !placedIds.has(table.id));
  const bounds = useMemo(
    () => planBounds({ version: 1, tables: placed, items: plan?.items ?? [] }),
    [placed, plan],
  );
  const tableById = useMemo(() => new Map(tables.map((table) => [table.id, table])), [tables]);

  const statsOf = (serverId: string | null) => {
    const mine = tables.filter((table) => (owners.get(table.id) ?? null) === serverId);
    return {
      count: mine.length,
      seats: mine.reduce((sum, table) => sum + (table.seats ?? 0), 0),
      occupied: mine.filter((table) => table.occupied).length,
    };
  };

  /** Donne ces tables au serveur choisi (ou les libère) : l'écran change tout de suite, la base suit. */
  const assign = (tableIds: string[], serverId: string | null) => {
    if (tableIds.length === 0) return;
    const before = owners;
    setOwners((previous) => {
      const next = new Map(previous);
      for (const id of tableIds) next.set(id, serverId);
      return next;
    });
    setError(null);
    startTransition(async () => {
      const result = await assignTablesAction({ tableIds, serverId });
      if (!result.ok) {
        setOwners(before);
        setError("L'attribution n'a pas pu être enregistrée. Réessayez.");
      }
    });
  };

  const toggleTable = (tableId: string) => {
    if (justDragged.current) return;
    const target = activeId === NONE ? null : activeId;
    const current = owners.get(tableId) ?? null;
    // Toucher une table déjà dans le carré du serveur choisi l'en retire.
    assign([tableId], current === target ? null : target);
  };

  /* ---------------------------------------------------------------- rectangle de sélection */

  const startLasso = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const frame = planRef.current?.getBoundingClientRect();
    if (!frame) return;
    const origin = { x: event.clientX, y: event.clientY };
    let box: Box | null = null;

    const move = (moveEvent: globalThis.PointerEvent) => {
      const dx = moveEvent.clientX - origin.x;
      const dy = moveEvent.clientY - origin.y;
      if (!box && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      box = {
        left: Math.min(origin.x, moveEvent.clientX) - frame.left,
        top: Math.min(origin.y, moveEvent.clientY) - frame.top,
        width: Math.abs(dx),
        height: Math.abs(dy),
      };
      setLasso(box);
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      setLasso(null);
      if (!box) return;
      justDragged.current = true;
      setTimeout(() => {
        justDragged.current = false;
      }, 0);
      // Sont prises les tables dont le centre est dans le rectangle.
      const scaleX = bounds.width / frame.width;
      const scaleY = bounds.height / frame.height;
      const left = bounds.x + box.left * scaleX;
      const top = bounds.y + box.top * scaleY;
      const right = left + box.width * scaleX;
      const bottom = top + box.height * scaleY;
      const inside = placed
        .filter((placement) => {
          const cx = placement.x + placement.width / 2;
          const cy = placement.y + placement.height / 2;
          return cx >= left && cx <= right && cy >= top && cy <= bottom;
        })
        .map((placement) => placement.id);
      assign(inside, activeId === NONE ? null : activeId);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  /* ---------------------------------------------------------------- équipe */

  const addServer = (event: FormEvent) => {
    event.preventDefault();
    const name = newName.trim();
    if (!name) return;
    startTransition(async () => {
      const result = await createServerAction({ name });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError(null);
      setNewName("");
      setServers((previous) => [...previous, result.server]);
      setActiveId(result.server.id);
    });
  };

  const patchServer = (serverId: string, changes: { name?: string; color?: string }) => {
    const before = servers;
    setServers((previous) =>
      previous.map((server) => (server.id === serverId ? { ...server, ...changes } : server)),
    );
    startTransition(async () => {
      const result = await updateServerAction({ serverId, ...changes });
      if (!result.ok) {
        setServers(before);
        setError("La modification n'a pas pu être enregistrée. Réessayez.");
      }
    });
  };

  const removeServer = (server: Server) => {
    startTransition(async () => {
      const result = await deleteServerAction({ serverId: server.id });
      if (!result.ok) {
        setError("Le serveur n'a pas pu être supprimé. Réessayez.");
        return;
      }
      setServers((previous) => previous.filter((entry) => entry.id !== server.id));
      setOwners((previous) => {
        const next = new Map(previous);
        for (const [tableId, owner] of next) if (owner === server.id) next.set(tableId, null);
        return next;
      });
      setEditingId(null);
      if (activeId === server.id) setActiveId(NONE);
    });
  };

  const free = statsOf(null);

  const tableButton = (table: BoardTable, style?: CSSProperties, round?: boolean) => {
    const owner = byId.get(owners.get(table.id) ?? "") ?? null;
    return (
      <button
        key={table.id}
        type="button"
        className={styles.table}
        data-round={round || undefined}
        data-owned={owner ? true : undefined}
        data-active={owner && owner.id === activeId ? true : undefined}
        style={{ ...style, "--server": owner?.color } as CSSProperties}
        aria-pressed={Boolean(owner && owner.id === activeId)}
        aria-label={`Table ${table.name}, ${owner ? `carré de ${owner.name}` : "sans serveur"}`}
        onClick={() => toggleTable(table.id)}
      >
        <span className={styles.tableName}>{table.name}</span>
        {owner ? <span className={styles.tableOwner}>{owner.name}</span> : null}
      </button>
    );
  };

  return (
    <div className={styles.board}>
      <section className={shared.card} aria-label="Équipe">
        <header className={shared.cardHead}>
          <h2 className={shared.cardTitle}>Équipe</h2>
          <span className={shared.muted}>{plural(servers.length, "serveur", "serveurs")}</span>
        </header>

        <form className={styles.add} onSubmit={addServer}>
          <input
            className={shared.input}
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            placeholder="Prénom du serveur"
            aria-label="Prénom du nouveau serveur"
            maxLength={SERVER_NAME_MAX}
          />
          <button
            type="submit"
            className={`${shared.button} ${shared.buttonPrimary}`}
            disabled={pending || !newName.trim()}
          >
            Ajouter
          </button>
        </form>

        {servers.length === 0 ? (
          <p className={`${shared.muted} ${styles.hint}`}>
            Ajoutez vos serveurs un par un. Vous pourrez ensuite donner à chacun ses tables sur le plan.
          </p>
        ) : (
          <ul className={styles.team} role="radiogroup" aria-label="Serveur à qui donner des tables">
            {servers.map((server) => {
              const stats = statsOf(server.id);
              const editing = editingId === server.id;
              return (
                <li
                  key={server.id}
                  className={styles.member}
                  data-active={server.id === activeId || undefined}
                >
                  <div className={styles.memberRow}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={server.id === activeId}
                      className={styles.memberPick}
                      onClick={() => setActiveId(server.id)}
                    >
                      <span className={styles.dot} style={{ background: server.color }} aria-hidden />
                      <span className={styles.memberText}>
                        <span className={styles.memberName}>{server.name}</span>
                        <span className={shared.muted}>
                          {stats.count === 0
                            ? "Aucune table"
                            : `${plural(stats.count, "table", "tables")} · ${plural(stats.seats, "couvert", "couverts")} · ${plural(stats.occupied, "occupée", "occupées")}`}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className={`${shared.button} ${styles.small}`}
                      aria-expanded={editing}
                      onClick={() => setEditingId(editing ? null : server.id)}
                    >
                      {editing ? "Fermer" : "Modifier"}
                    </button>
                  </div>

                  {editing ? (
                    <div className={styles.edit}>
                      <label className={styles.editField}>
                        <span className={shared.muted}>Prénom</span>
                        <input
                          className={shared.input}
                          defaultValue={server.name}
                          maxLength={SERVER_NAME_MAX}
                          onBlur={(event) => {
                            const name = event.target.value.trim();
                            if (name && name !== server.name) patchServer(server.id, { name });
                            else event.target.value = server.name;
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") event.currentTarget.blur();
                          }}
                        />
                      </label>
                      <div className={styles.editField} role="group" aria-label="Couleur du carré">
                        <span className={shared.muted}>Couleur du carré</span>
                        <div className={styles.swatches}>
                          {SERVER_COLORS.map((color) => (
                            <button
                              key={color}
                              type="button"
                              className={styles.swatch}
                              style={{ background: color }}
                              aria-label={`Couleur ${color}`}
                              aria-pressed={server.color === color}
                              onClick={() => patchServer(server.id, { color })}
                            />
                          ))}
                        </div>
                      </div>
                      {removingId === server.id ? (
                        <div className={styles.confirm}>
                          <button
                            type="button"
                            className={`${shared.button} ${shared.buttonDanger} ${styles.small}`}
                            disabled={pending}
                            onClick={() => removeServer(server)}
                          >
                            Confirmer le retrait de {server.name}
                          </button>
                          <button
                            type="button"
                            className={`${shared.button} ${styles.small}`}
                            onClick={() => setRemovingId(null)}
                          >
                            Garder
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className={`${shared.button} ${shared.buttonDanger} ${styles.small}`}
                          onClick={() => setRemovingId(server.id)}
                        >
                          Retirer de l&apos;équipe
                        </button>
                      )}
                      <p className={shared.muted}>Ses tables redeviennent sans serveur.</p>
                    </div>
                  ) : null}
                </li>
              );
            })}
            <li className={styles.member} data-active={activeId === NONE || undefined}>
              <div className={styles.memberRow}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={activeId === NONE}
                  className={styles.memberPick}
                  onClick={() => setActiveId(NONE)}
                >
                  <span className={styles.dot} data-none aria-hidden />
                  <span className={styles.memberText}>
                    <span className={styles.memberName}>Sans serveur</span>
                    <span className={shared.muted}>
                      {free.count === 0
                        ? "Toutes les tables ont un serveur"
                        : `${plural(free.count, "table", "tables")} à attribuer`}
                    </span>
                  </span>
                </button>
              </div>
            </li>
          </ul>
        )}
      </section>

      <section className={shared.card} aria-label="Carrés de tables">
        <header className={shared.cardHead}>
          <h2 className={shared.cardTitle}>Carrés de tables</h2>
          <span className={shared.muted}>
            {active
              ? `Touchez les tables de ${active.name}, ou tracez un rectangle pour prendre tout un carré.`
              : servers.length === 0
                ? "Ajoutez d'abord un serveur."
                : "Touchez une table, ou tracez un rectangle, pour la retirer de son carré."}
          </span>
        </header>

        {servers.length > 0 ? (
          <p className={`${shared.muted} ${styles.hint}`}>
            Les carrés s&apos;affichent aussi pendant le service :{" "}
            <Link href="/dashboard?vue=serveurs" className={shared.rowLink}>
              voir le plan en direct par serveur
            </Link>
            .
          </p>
        ) : null}

        {error ? (
          <p className={`${shared.rowError} ${styles.hint}`} role="alert">
            {error}
          </p>
        ) : null}

        {tables.length === 0 ? (
          <p className={`${shared.muted} ${styles.hint}`}>
            Aucune table pour l&apos;instant. Créez le plan de salle dans « En direct », puis revenez ici.
          </p>
        ) : (
          <div className={styles.planArea}>
            {placed.length > 0 ? (
              <div
                ref={planRef}
                className={styles.plan}
                style={{ "--ratio": bounds.width / bounds.height } as CSSProperties}
                onPointerDown={startLasso}
              >
                {(plan?.items ?? [])
                  .filter((item) => item.kind !== "room" && item.kind !== "label")
                  .map((item) => (
                    <span
                      key={item.id}
                      className={styles.decor}
                      aria-hidden
                      style={{
                        left: `${((item.x - bounds.x) / bounds.width) * 100}%`,
                        top: `${((item.y - bounds.y) / bounds.height) * 100}%`,
                        width: `${(item.width / bounds.width) * 100}%`,
                        height: `${(item.height / bounds.height) * 100}%`,
                      }}
                    />
                  ))}
                {placed.map((placement) => {
                  const table = tableById.get(placement.id);
                  if (!table) return null;
                  return tableButton(
                    table,
                    {
                      position: "absolute",
                      left: `${((placement.x - bounds.x) / bounds.width) * 100}%`,
                      top: `${((placement.y - bounds.y) / bounds.height) * 100}%`,
                      width: `${(placement.width / bounds.width) * 100}%`,
                      height: `${(placement.height / bounds.height) * 100}%`,
                    },
                    placement.shape === "round",
                  );
                })}
                {lasso ? <span className={styles.lasso} style={lasso} aria-hidden /> : null}
              </div>
            ) : null}

            {unplaced.length > 0 ? (
              <div className={styles.unplaced}>
                {placed.length > 0 ? (
                  <p className={shared.muted}>Tables qui ne sont pas encore sur le plan</p>
                ) : null}
                <div className={styles.chips}>{unplaced.map((table) => tableButton(table))}</div>
              </div>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
