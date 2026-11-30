"use client";

import { type ComponentType, type SVGProps, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  Dialog,
  DialogTrigger,
  Heading,
  Menu,
  MenuItem,
  MenuTrigger,
  Popover,
} from "react-aria-components";

import {
  CheckIcon,
  ChevronDownIcon,
  ExpandIcon,
  LocateIcon,
  MinusIcon,
  MoveIcon,
  PlusIcon,
  SparklesIcon,
  TableIcon,
  UsersIcon,
  VideoIcon,
} from "@/components/dashboard/icons";
import {
  buildPlanFromCameras,
  EMPTY_PLAN,
  type FloorPlan,
  ITEM_KINDS,
  ITEM_LABELS,
  type ItemKind,
  newItem,
  planBounds,
  type PlanItem,
  reconcilePlan,
  type TablePlacement,
  tableSize,
} from "@/lib/floor-plan";
import { subscribeSalle } from "@/lib/salle-stream";
import type { Server } from "@/lib/server-types";
import {
  CAMERA_OFFLINE_AFTER_MS,
  type SalleCamera,
  type SalleSnapshot,
  type SalleTable,
  type TableService,
} from "@/lib/salle-types";

import {
  createTableAction,
  deleteTableAction,
  savePlanAction,
  setTableServiceAction,
  updateTableAction,
} from "./actions";
import { assignTablesAction } from "../serveurs/actions";
import styles from "./live-floor.module.css";
import { Notifications } from "./notifications";
import { Minimap } from "./minimap";
import { NO_CAMERA, PlanLayer, type Selection, type ViewMode } from "./plan-items";
import { ItemDetails, SidePanel, TableBadge, type TableChanges, TableDetails } from "./side-panel";
import { displayStatus, type DisplayStatus, STATUSES, statusLabel, tableName } from "./statuses";
import { useMapView } from "./use-map-view";

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

/** État de la salle au chargement de la page ; il est ensuite tenu à jour en temps réel. */
export type LiveInitial = Pick<SalleSnapshot, "generatedAt" | "tables" | "cameras" | "events"> & {
  plan: FloorPlan | null;
  /** Équipe de salle : sert à l'onglet « Serveurs » du plan et au volet d'une table. */
  servers: Server[];
};

const MAX_EVENTS = 20;

/* ------------------------------------------------------------------ données en direct */

/** Tables, caméras et dernières actions en direct (connexion temps réel partagée avec la barre du haut). */
function useLiveSalle(restaurantId: string, initial: LiveInitial) {
  const [tables, setTables] = useState(() => new Map(initial.tables.map((table) => [table.id, table])));
  const [cameras, setCameras] = useState(initial.cameras);
  const [events, setEvents] = useState(initial.events);
  // Démarre à l'heure du serveur : même rendu côté serveur et à l'hydratation.
  const [now, setNow] = useState(() => new Date(initial.generatedAt).getTime());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const resync = async () => {
      const response = await fetch(`/api/salle/snapshot?restaurant=${encodeURIComponent(restaurantId)}`, {
        cache: "no-store",
      });
      if (!response.ok) return;
      const snapshot = (await response.json()) as SalleSnapshot;
      setTables(new Map(snapshot.tables.map((table) => [table.id, table])));
      setCameras(snapshot.cameras);
      setEvents(snapshot.events);
    };
    return subscribeSalle(restaurantId, {
      onReady: (reconnected) => {
        if (reconnected) void resync();
      },
      onMessage: (message) => {
        if (message.kind === "status") {
          const { tableId, status, people, occupiedSince, updatedAt, service } = message.data;
          setTables((previous) => {
            const table = previous.get(tableId);
            return table
              ? new Map(previous).set(tableId, {
                  ...table,
                  status,
                  people,
                  occupiedSince,
                  updatedAt,
                  service,
                })
              : previous;
          });
        } else if (message.kind === "event") {
          setEvents((previous) =>
            previous.some((event) => event.id === message.data.id)
              ? previous
              : [message.data, ...previous].sort((a, b) => b.id - a.id).slice(0, MAX_EVENTS),
          );
        } else {
          setCameras((previous) =>
            previous.map((camera) =>
              camera.id === message.data.id ? { ...camera, ...message.data } : camera,
            ),
          );
        }
      },
    });
  }, [restaurantId]);

  const patchTable = useCallback((tableId: string, changes: Partial<SalleTable>) => {
    setTables((previous) => {
      const table = previous.get(tableId);
      return table ? new Map(previous).set(tableId, { ...table, ...changes }) : previous;
    });
  }, []);
  const addTable = useCallback((table: SalleTable) => {
    setTables((previous) => new Map(previous).set(table.id, table));
  }, []);
  const removeTable = useCallback((tableId: string) => {
    setTables((previous) => {
      const next = new Map(previous);
      next.delete(tableId);
      return next;
    });
  }, []);

  return { tables, cameras, events, now, patchTable, addTable, removeTable };
}

const isOnline = (camera: SalleCamera, now: number) =>
  camera.lastSeenAt !== null && now - new Date(camera.lastSeenAt).getTime() <= CAMERA_OFFLINE_AFTER_MS;

/* ------------------------------------------------------------------ menus */

function FilterMenu({
  label,
  value,
  options,
  onChange,
  buttonLabel,
  className,
}: {
  label: string;
  value: string;
  options: { id: string; label: string }[];
  onChange: (value: string) => void;
  buttonLabel: string;
  className: string | undefined;
}) {
  return (
    <MenuTrigger>
      <Button aria-label={`${label} : ${buttonLabel}`} className={`${styles.select} ${className ?? ""}`}>
        <span>{buttonLabel}</span>
        <ChevronDownIcon />
      </Button>
      <Popover placement="bottom start" offset={6} className={styles.popover}>
        <Menu
          aria-label={label}
          className={styles.menu}
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={[value]}
          onSelectionChange={(keys) => {
            if (keys === "all") return;
            const [key] = keys;
            if (typeof key === "string") onChange(key);
          }}
        >
          {options.map((option) => (
            <MenuItem key={option.id} id={option.id} className={styles.menuItem}>
              {option.label}
            </MenuItem>
          ))}
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}

/** Panneau « Créer le plan automatiquement » : ce que voient les caméras, puis la création. */
function CreatePlan({
  cameras,
  tables,
  now,
  replacing,
  primary,
  onCreate,
}: {
  cameras: SalleCamera[];
  tables: SalleTable[];
  now: number;
  replacing: boolean;
  primary: boolean;
  onCreate: () => void;
}) {
  return (
    <DialogTrigger>
      <Button className={`${styles.action} ${primary ? styles.actionPrimary : ""}`}>
        <SparklesIcon />
        {primary ? "Créer le plan automatiquement" : "Création automatique"}
      </Button>
      <Popover placement="bottom end" offset={8} className={`${styles.popover} ${styles.createPanel}`}>
        <Dialog className={styles.createDialog}>
          {({ close }) => (
            <>
              <Heading slot="title" className={styles.createTitle}>
                Créer le plan automatiquement
              </Heading>
              <p className={styles.createText}>
                Toutes vos tables sont réunies dans un seul plan, posées là où vos caméras les voient. Vous
                pourrez ensuite tout ajuster : déplacer les tables, ajouter des murs, un bar, d&apos;autres
                tables.
              </p>

              {cameras.length === 0 ? (
                <p className={styles.createEmpty}>Aucune caméra n&apos;est encore reliée à ce restaurant.</p>
              ) : (
                <ul className={styles.cameraList}>
                  {cameras.map((camera) => {
                    const count = tables.filter((table) => table.cameraId === camera.id).length;
                    const online = isOnline(camera, now);
                    return (
                      <li key={camera.id} className={styles.cameraItem}>
                        <VideoIcon />
                        <span className={styles.cameraName}>{camera.name}</span>
                        <span className={styles.cameraMeta}>
                          {count} table{count > 1 ? "s" : ""}
                          {camera.layout ? " · positions reçues" : " · positions non reçues"}
                        </span>
                        <span className={styles.cameraState} data-online={online || undefined}>
                          {online ? "En ligne" : "Hors ligne"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {cameras.some((camera) => !camera.layout) ? (
                <p className={styles.createEmpty}>
                  Une caméra transmet la position de ses tables à son démarrage. Tant qu&apos;elle ne l&apos;a
                  pas fait, ses tables sont rangées en grille.
                </p>
              ) : null}
              {replacing ? (
                <p className={styles.createWarning}>Le plan actuel (positions, murs, décor) sera remplacé.</p>
              ) : null}

              <div className={styles.createActions}>
                <Button
                  className={`${styles.action} ${styles.actionPrimary}`}
                  isDisabled={tables.length === 0}
                  onPress={() => {
                    onCreate();
                    close();
                  }}
                >
                  <SparklesIcon />
                  {replacing ? "Remplacer le plan" : "Créer le plan"}
                </Button>
              </div>
            </>
          )}
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}

/* ------------------------------------------------------------------ page */

const VIEWS: { id: ViewMode; label: string; icon: Icon }[] = [
  { id: "plan", label: "Plan de salle", icon: TableIcon },
  { id: "servers", label: "Serveurs", icon: UsersIcon },
];

type SaveState = "idle" | "saving" | "saved" | "error";

const NO_PLACEMENTS: TablePlacement[] = [];

const SAVE_LABELS: Record<Exclude<SaveState, "idle">, string> = {
  saving: "Enregistrement…",
  saved: "Enregistré",
  error: "Échec de l'enregistrement",
};

/** Décor proposé dans l'éditeur (le contour de salle n'en fait plus partie : le cadre du plan suffit). */
const PALETTE_KINDS = ITEM_KINDS.filter((kind) => kind !== "room");

/** En dessous de cette échelle, on regarde la salle de loin : les textes ne sont plus lisibles. */
const FAR_SCALE = 0.45;

/** Place prise dans le cadre par les barres flottantes (en haut : barre d'outils ; en bas : légende). */
const MAP_INSETS = { top: 74, right: 0, bottom: 62, left: 0 };

/** Les pièces en dessous, le reste du décor au-dessus, dans l'ordre d'ajout. */
const layer = (item: PlanItem) => (item.kind === "room" ? 0 : 1);

export function LiveFloor({
  restaurantId,
  initial,
  initialView = "plan",
  initialTableId = null,
}: {
  restaurantId: string;
  initial: LiveInitial;
  /** Onglet affiché à l'arrivée (lien venu d'un autre onglet du tableau de bord). */
  initialView?: ViewMode;
  /** Table dont le volet est ouvert à l'arrivée. */
  initialTableId?: string | null;
}) {
  const live = useLiveSalle(restaurantId, initial);
  const { patchTable, addTable, removeTable } = live;

  const [view, setView] = useState<ViewMode>(initialView);
  const [zone, setZone] = useState("all");
  const [status, setStatus] = useState("all");
  const [editing, setEditing] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(
    initialTableId ? { kind: "table", id: initialTableId } : null,
  );
  const [error, setError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const floorRef = useRef<HTMLDivElement>(null);

  /* ---- plan : état local, enregistré en base peu après chaque modification ---- */

  const [storedPlan, setStoredPlan] = useState<FloorPlan | null>(initial.plan);
  const [dirty, setDirty] = useState(0);
  const [saveState, setSaveState] = useState<SaveState>("idle");

  const tableList = useMemo(() => [...live.tables.values()], [live.tables]);
  const serverMap = useMemo(
    () => new Map(initial.servers.map((server) => [server.id, server])),
    [initial.servers],
  );
  const plan = useMemo(
    () => (storedPlan ? reconcilePlan(storedPlan, tableList) : null),
    [storedPlan, tableList],
  );

  const updatePlan = (change: (current: FloorPlan) => FloorPlan) => {
    setStoredPlan((current) => change(reconcilePlan(current ?? EMPTY_PLAN, tableList)));
    setDirty((count) => count + 1);
    setSaveState("saving");
  };

  useEffect(() => {
    if (dirty === 0) return;
    const id = setTimeout(async () => {
      const result = await savePlanAction(storedPlan);
      setSaveState(result.ok ? "saved" : "error");
    }, 500);
    return () => clearTimeout(id);
  }, [dirty, storedPlan]);

  /* ---- carte ---- */

  // Le cadrage automatique suit le plan enregistré, pas chaque déplacement en cours dans l'éditeur.
  const [frame, setFrame] = useState(() => planBounds(initial.plan ?? EMPTY_PLAN));
  const {
    viewportRef,
    view: mapView,
    size: mapSize,
    roaming,
    animating,
    panning,
    fit,
    zoomIn,
    zoomOut,
    getScale,
    viewCenter,
    centerOn,
    reveal,
    settle,
    handlers: mapHandlers,
  } = useMapView({
    bounds: frame,
    insets: MAP_INSETS,
    editing,
    onBackgroundClick: () => setSelection(null),
  });

  useEffect(() => {
    const onChange = () => setIsFullscreen(document.fullscreenElement === floorRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void floorRef.current?.requestFullscreen();
  };

  const reframe = (next: FloorPlan) => {
    const bounds = planBounds(next);
    setFrame(bounds);
    fit(bounds);
  };

  /* ---- actions ---- */

  const report = (result: { ok: boolean; error?: string }) => {
    setError(result.ok ? null : (result.error ?? "L'enregistrement a échoué."));
  };

  const createFromCameras = () => {
    const created = buildPlanFromCameras(live.cameras, tableList);
    updatePlan(() => created);
    setSelection(null);
    setEditing(true);
    reframe(created);
  };

  const startEditing = () => {
    // Pas encore de plan : on part d'un plan vide (les tables existantes y sont posées d'office).
    if (!plan) updatePlan((current) => current);
    setEditing(true);
  };

  const finishEditing = () => {
    setEditing(false);
    if (selection?.kind === "item") setSelection(null);
    if (plan) setFrame(planBounds(plan));
  };

  const openTable = (tableId: string) => {
    setSelection({ kind: "table", id: tableId });
    const placement = plan?.tables.find((entry) => entry.id === tableId);
    const viewport = viewportRef.current?.getBoundingClientRect();
    if (!placement || !viewport) return;
    // Le volet couvre la moitié droite de l'écran : la table doit rester visible à gauche.
    reveal(
      placement.x + placement.width / 2,
      placement.y + placement.height / 2,
      Math.max(0, viewport.right - window.innerWidth / 2),
    );
  };

  const patchPlacement = (tableId: string, changes: Partial<TablePlacement>) =>
    updatePlan((current) => ({
      ...current,
      tables: current.tables.map((entry) => (entry.id === tableId ? { ...entry, ...changes } : entry)),
    }));
  const patchItem = (itemId: string, changes: Partial<PlanItem>) =>
    updatePlan((current) => ({
      ...current,
      items: current.items.map((entry) => (entry.id === itemId ? { ...entry, ...changes } : entry)),
    }));

  const addDecor = (kind: ItemKind) => {
    const item = newItem(kind, viewCenter());
    updatePlan((current) => ({ ...current, items: [...current.items, item] }));
    setSelection({ kind: "item", id: item.id });
  };

  const addNewTable = async (shape: TablePlacement["shape"]) => {
    const center = viewCenter();
    const result = await createTableAction(4);
    report(result);
    if (!result.ok) return;
    const created = result.data;
    const size = tableSize(4, shape);
    addTable(created);
    updatePlan((current) => ({
      ...current,
      tables: [
        ...current.tables.filter((entry) => entry.id !== created.id),
        {
          id: created.id,
          x: Math.round(center.x - size.width / 2),
          y: Math.round(center.y - size.height / 2),
          ...size,
          shape,
          color: null,
        },
      ],
    }));
    setSelection({ kind: "table", id: created.id });
  };

  const changeTable = async (table: SalleTable, changes: TableChanges) => {
    patchTable(table.id, changes);
    report(await updateTableAction({ tableId: table.id, ...changes }));
  };

  const changeServer = async (table: SalleTable, serverId: string | null) => {
    patchTable(table.id, { serverId });
    report(await assignTablesAction({ tableIds: [table.id], serverId }));
  };

  const changeService = async (table: SalleTable, service: TableService | null) => {
    patchTable(table.id, { service });
    report(await setTableServiceAction({ tableId: table.id, service }));
  };

  const removeSelectedTable = async (table: SalleTable) => {
    const result = await deleteTableAction(table.id);
    report(result);
    if (!result.ok) return;
    setSelection(null);
    removeTable(table.id);
    updatePlan((current) => ({
      ...current,
      tables: current.tables.filter((entry) => entry.id !== table.id),
    }));
  };

  /* ---- calque du plan : ses gestes passent par des fonctions qui ne changent jamais ---- */

  const actions = {
    openTable,
    openItem: (itemId: string) => setSelection({ kind: "item", id: itemId }),
    moveTable: (tableId: string, x: number, y: number) => patchPlacement(tableId, { x, y }),
    resizeTable: (tableId: string, width: number, height: number) => {
      // Une table ronde reste ronde.
      const round = plan?.tables.find((entry) => entry.id === tableId)?.shape === "round";
      const side = Math.max(width, height);
      patchPlacement(tableId, round ? { width: side, height: side } : { width, height });
    },
    moveItem: (itemId: string, x: number, y: number) => patchItem(itemId, { x, y }),
    resizeItem: (itemId: string, width: number, height: number) => patchItem(itemId, { width, height }),
  };
  const latest = useRef(actions);
  useEffect(() => {
    latest.current = actions;
  });
  const [layerHandlers] = useState(() => ({
    getScale,
    onOpenTable: (tableId: string) => latest.current.openTable(tableId),
    onOpenItem: (itemId: string) => latest.current.openItem(itemId),
    onMoveTable: (tableId: string, x: number, y: number) => latest.current.moveTable(tableId, x, y),
    onResizeTable: (tableId: string, width: number, height: number) =>
      latest.current.resizeTable(tableId, width, height),
    onMoveItem: (itemId: string, x: number, y: number) => latest.current.moveItem(itemId, x, y),
    onResizeItem: (itemId: string, width: number, height: number) =>
      latest.current.resizeItem(itemId, width, height),
  }));

  /* ---- notifications : seules les actions arrivées depuis l'ouverture de la page comptent ---- */

  const [readUpTo, setReadUpTo] = useState(() => Math.max(0, ...initial.events.map((event) => event.id)));
  const unread = live.events.filter((event) => event.id > readUpTo).length;

  /* ---- affichage ---- */

  const zoneOptions = [
    { id: "all", label: "Toutes les zones" },
    ...live.cameras.map((camera) => ({ id: camera.id, label: camera.name })),
    ...(tableList.some((table) => !table.cameraId) ? [{ id: NO_CAMERA, label: "Sans caméra" }] : []),
  ];
  const statusOptions = [{ id: "all", label: "Tous les statuts" }, ...STATUSES];
  const zoneFilter = zoneOptions.some((option) => option.id === zone) ? zone : "all";

  const selectedTable = selection?.kind === "table" ? live.tables.get(selection.id) : undefined;
  const selectedPlacement = selectedTable
    ? plan?.tables.find((entry) => entry.id === selectedTable.id)
    : undefined;
  const selectedItem =
    selection?.kind === "item" && editing
      ? plan?.items.find((entry) => entry.id === selection.id)
      : undefined;
  const selectedCamera = selectedTable
    ? (live.cameras.find((camera) => camera.id === selectedTable.cameraId) ?? null)
    : null;
  const panelOpen = Boolean((selectedTable && selectedPlacement) || selectedItem);

  const items = useMemo(() => (plan ? [...plan.items].sort((a, b) => layer(a) - layer(b)) : []), [plan]);
  const usedStatuses = new Set(tableList.map((table) => displayStatus(table)));
  const legend = STATUSES.filter(
    (entry) => entry.id === "free" || entry.id === "occupied" || usedStatuses.has(entry.id),
  );

  return (
    <div className={styles.page}>
      <div ref={floorRef} className={styles.floor} data-editing={editing || undefined}>
        <div
          ref={viewportRef}
          className={styles.viewport}
          data-panning={panning || undefined}
          tabIndex={0}
          role="application"
          aria-label="Plan de salle. Faites glisser pour vous promener dans la salle, molette ou touches + et − pour zoomer, 0 pour voir toute la salle."
          style={
            mapView
              ? {
                  backgroundPosition: `${mapView.x}px ${mapView.y}px`,
                  backgroundSize: `${40 * mapView.k}px ${40 * mapView.k}px`,
                }
              : undefined
          }
          {...mapHandlers}
        >
          <div
            className={styles.plan}
            data-ready={mapView ? true : undefined}
            // Vue de très loin : les textes sous les tables sont masqués, seuls les pions restent.
            data-far={mapView && mapView.k < FAR_SCALE ? true : undefined}
            data-animating={animating || undefined}
            style={
              mapView
                ? { transform: `translate3d(${mapView.x}px, ${mapView.y}px, 0) scale(${mapView.k})` }
                : undefined
            }
          >
            <PlanLayer
              items={items}
              placements={plan?.tables ?? NO_PLACEMENTS}
              tables={live.tables}
              servers={serverMap}
              view={view}
              now={live.now}
              zone={zoneFilter}
              status={status}
              editing={editing}
              selection={selection}
              handlers={layerHandlers}
            />
          </div>
        </div>

        {!plan ? (
          <div className={styles.empty}>
            <h2 className={styles.emptyTitle}>Le plan de votre salle</h2>
            <p className={styles.emptyText}>
              Créez-le en un clic à partir de ce que voient vos caméras, puis ajustez-le pour qu&apos;il
              ressemble à votre restaurant.
            </p>
            <div className={styles.emptyActions}>
              <CreatePlan
                cameras={live.cameras}
                tables={tableList}
                now={live.now}
                replacing={false}
                primary
                onCreate={createFromCameras}
              />
              <button type="button" className={styles.action} onClick={startEditing}>
                Partir d&apos;un plan vide
              </button>
            </div>
          </div>
        ) : null}

        {plan && mapView && roaming ? (
          <Minimap
            bounds={frame}
            view={mapView}
            size={mapSize}
            placements={plan.tables}
            tables={live.tables}
            onJump={centerOn}
          />
        ) : null}

        <div className={styles.mapControls}>
          <div className={styles.zoomGroup}>
            <button type="button" aria-label="Zoom avant" className={styles.mapButton} onClick={zoomIn}>
              <PlusIcon />
            </button>
            <button type="button" aria-label="Zoom arrière" className={styles.mapButton} onClick={zoomOut}>
              <MinusIcon />
            </button>
          </div>
          <button
            type="button"
            aria-label="Voir toute la salle"
            title="Voir toute la salle"
            className={`${styles.mapButton} ${styles.mapButtonSolo}`}
            onClick={() => (plan ? reframe(plan) : fit())}
          >
            <LocateIcon />
          </button>
          <button
            type="button"
            aria-label={isFullscreen ? "Quitter le plein écran" : "Plein écran"}
            title={isFullscreen ? "Quitter le plein écran" : "Plein écran"}
            aria-pressed={isFullscreen}
            className={`${styles.mapButton} ${styles.mapButtonSolo}`}
            onClick={toggleFullscreen}
          >
            <ExpandIcon />
          </button>
        </div>

        {plan ? (
          view === "servers" && initial.servers.length > 0 ? (
            <ul className={styles.legend} aria-label="Légende des serveurs">
              {initial.servers.map((server) => (
                <li key={server.id} className={styles.legendItem}>
                  <span className={styles.legendDot} style={{ background: server.color }} aria-hidden />
                  {server.name} · {tableList.filter((table) => table.serverId === server.id).length}
                </li>
              ))}
            </ul>
          ) : (
            <ul className={styles.legend} aria-label="Légende des statuts">
              {legend.map((entry) => (
                <li key={entry.id} className={styles.legendItem}>
                  <span className={styles.legendDot} data-status={entry.id} aria-hidden />
                  {entry.label}
                </li>
              ))}
            </ul>
          )
        ) : null}

        <div className={styles.toolbar}>
          {editing ? (
            <>
              <div className={styles.palette} role="toolbar" aria-label="Ajouter au plan">
                <span className={styles.paletteLabel}>Ajouter</span>
                <button type="button" className={styles.chip} onClick={() => void addNewTable("rect")}>
                  <PlusIcon />
                  Table
                </button>
                <button type="button" className={styles.chip} onClick={() => void addNewTable("round")}>
                  <PlusIcon />
                  Table ronde
                </button>
                {PALETTE_KINDS.map((kind) => (
                  <button key={kind} type="button" className={styles.chip} onClick={() => addDecor(kind)}>
                    <PlusIcon />
                    {ITEM_LABELS[kind]}
                  </button>
                ))}
              </div>

              <div className={styles.toolbarSpacer} />

              {saveState === "idle" ? null : (
                <span className={styles.saveState} role="status" data-state={saveState}>
                  {SAVE_LABELS[saveState]}
                </span>
              )}
              <CreatePlan
                cameras={live.cameras}
                tables={tableList}
                now={live.now}
                replacing={Boolean(plan && (plan.tables.length > 0 || plan.items.length > 0))}
                primary={false}
                onCreate={createFromCameras}
              />
              <button
                type="button"
                className={`${styles.action} ${styles.actionPrimary}`}
                onClick={finishEditing}
              >
                <CheckIcon />
                Terminer
              </button>
            </>
          ) : (
            <>
              <div className={styles.tabs} role="tablist" aria-label="Affichage du plan">
                {VIEWS.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    role="tab"
                    aria-selected={view === entry.id}
                    className={`${styles.tab} ${view === entry.id ? styles.tabActive : ""}`}
                    onClick={() => setView(entry.id)}
                  >
                    <entry.icon />
                    {entry.label}
                  </button>
                ))}
              </div>

              <div className={styles.toolbarSpacer} />

              <FilterMenu
                label="Zone"
                value={zoneFilter}
                options={zoneOptions}
                onChange={setZone}
                buttonLabel={
                  zoneFilter === "all"
                    ? "Zone"
                    : (zoneOptions.find((option) => option.id === zoneFilter)?.label ?? "")
                }
                className={styles.selectZone}
              />
              <FilterMenu
                label="Statut"
                value={status}
                options={statusOptions}
                onChange={setStatus}
                buttonLabel={status === "all" ? "Statut" : statusLabel(status as DisplayStatus)}
                className={styles.selectStatus}
              />
              <button type="button" className={styles.action} onClick={startEditing}>
                <MoveIcon />
                Arranger
              </button>
            </>
          )}
        </div>

        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
      </div>

      <Notifications
        unread={unread}
        recent={live.events.slice(0, 3)}
        nameOf={(tableId) => {
          const table = live.tables.get(tableId);
          return table ? tableName(table) : "?";
        }}
        onOpenTable={openTable}
        onRead={() => setReadUpTo(Math.max(0, ...live.events.map((event) => event.id)))}
      />

      <SidePanel
        open={panelOpen}
        eyebrow={selectedItem ? "Plan" : "Table"}
        title={selectedTable ? tableName(selectedTable) : selectedItem ? ITEM_LABELS[selectedItem.kind] : ""}
        badge={selectedTable ? <TableBadge table={selectedTable} /> : undefined}
        onClose={() => {
          setSelection(null);
          settle();
        }}
      >
        {selectedTable && selectedPlacement ? (
          <TableDetails
            key={selectedTable.id}
            table={selectedTable}
            placement={selectedPlacement}
            camera={selectedCamera}
            cameraOnline={selectedCamera ? isOnline(selectedCamera, live.now) : false}
            events={live.events.filter((event) => event.tableId === selectedTable.id).slice(0, 5)}
            now={live.now}
            servers={initial.servers}
            onService={(service) => void changeService(selectedTable, service)}
            onServer={(serverId) => void changeServer(selectedTable, serverId)}
            onTable={(changes) => void changeTable(selectedTable, changes)}
            onPlacement={(changes) => {
              const next = { ...selectedPlacement, ...changes };
              // Une table ronde reste ronde : même largeur et même profondeur.
              if (next.shape === "round") {
                const size = changes.height ?? changes.width ?? Math.max(next.width, next.height);
                next.width = size;
                next.height = size;
              } else if (changes.shape === "rect") {
                Object.assign(next, tableSize(selectedTable.seats, "rect"));
              }
              patchPlacement(selectedTable.id, next);
            }}
            onDelete={() => void removeSelectedTable(selectedTable)}
          />
        ) : selectedItem ? (
          <ItemDetails
            key={selectedItem.id}
            item={selectedItem}
            onChange={(changes) => patchItem(selectedItem.id, changes)}
            onDelete={() => {
              setSelection(null);
              updatePlan((current) => ({
                ...current,
                items: current.items.filter((entry) => entry.id !== selectedItem.id),
              }));
            }}
          />
        ) : null}
      </SidePanel>
    </div>
  );
}
