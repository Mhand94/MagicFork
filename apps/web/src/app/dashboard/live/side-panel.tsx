"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useRef } from "react";

import {
  FLOORS,
  type Floor,
  ITEM_LABELS,
  type PlanItem,
  TABLE_COLORS,
  type TablePlacement,
  type TableShape,
} from "@/lib/floor-plan";
import { cameraHref } from "@/lib/client-key";
import type { SalleCamera, SalleEvent, SalleTable, ServiceStep, TableService } from "@/lib/salle-types";
import type { Server } from "@/lib/server-types";

import styles from "./side-panel.module.css";
import {
  describeEvent,
  displayStatus,
  elapsedMinutes,
  formatClock,
  formatElapsed,
  statusLabel,
  STEPS,
  tableName,
} from "./statuses";

/* ------------------------------------------------------------------ volet */

/**
 * Volet de détail : il occupe la moitié droite de l'écran, par-dessus le plan qui reste utilisable
 * à gauche. Échap ou le bouton le referme.
 */
export function SidePanel({
  open,
  eyebrow,
  title,
  badge,
  onClose,
  children,
}: {
  open: boolean;
  eyebrow: string;
  title: string;
  badge?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  return (
    <aside
      className={styles.panel}
      data-open={open || undefined}
      aria-hidden={!open}
      aria-label={`${eyebrow} ${title}`}
    >
      <header className={styles.header}>
        <div className={styles.heading}>
          <span className={styles.eyebrow}>{eyebrow}</span>
          <h2 className={styles.title}>{title}</h2>
        </div>
        {badge}
        <button
          ref={closeRef}
          type="button"
          className={styles.close}
          aria-label="Fermer le volet"
          tabIndex={open ? 0 : -1}
          onClick={onClose}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            aria-hidden
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </header>
      <div className={styles.body}>{open ? children : null}</div>
    </aside>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <div className={styles.sectionHead}>
        <h3 className={styles.sectionTitle}>{title}</h3>
        {hint ? <span className={styles.sectionHint}>{hint}</span> : null}
      </div>
      {children}
    </section>
  );
}

/* ------------------------------------------------------------------ champs */

/**
 * Champ qui s'enregistre en quittant le champ ou avec Entrée. `value` vient du serveur : le champ
 * est recréé quand elle change (clé), ce qui garde l'affichage à jour sans état local.
 */
function Field({
  label,
  value,
  onCommit,
  type = "text",
  placeholder,
  suffix,
  wide,
  multiline,
}: {
  label: string;
  value: string;
  onCommit: (value: string) => void;
  type?: "text" | "number" | "time";
  placeholder?: string;
  suffix?: string;
  wide?: boolean;
  multiline?: boolean;
}) {
  const commit = (next: string) => {
    if (next.trim() !== value) onCommit(next.trim());
  };
  return (
    <label className={styles.field} data-wide={wide || undefined}>
      <span className={styles.fieldLabel}>{label}</span>
      <span className={styles.control}>
        {multiline ? (
          <textarea
            key={value}
            className={styles.input}
            defaultValue={value}
            placeholder={placeholder}
            rows={3}
            onBlur={(event) => commit(event.currentTarget.value)}
          />
        ) : (
          <input
            key={value}
            className={styles.input}
            type={type}
            inputMode={type === "number" ? "decimal" : undefined}
            min={type === "number" ? 0 : undefined}
            defaultValue={value}
            placeholder={placeholder}
            onBlur={(event) => commit(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
            }}
          />
        )}
        {suffix ? <span className={styles.suffix}>{suffix}</span> : null}
      </span>
    </label>
  );
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { id: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className={styles.field} role="group" aria-label={label}>
      <span className={styles.fieldLabel}>{label}</span>
      <div className={styles.segments}>
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            className={styles.segment}
            aria-pressed={value === option.id}
            onClick={() => onChange(option.id)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className={styles.field} role="group" aria-label={label}>
      <span className={styles.fieldLabel}>{label}</span>
      <div className={styles.stepper}>
        <button
          type="button"
          aria-label="Retirer une chaise"
          disabled={value <= min}
          onClick={() => onChange(value - 1)}
        >
          −
        </button>
        <output className={styles.stepperValue}>{value}</output>
        <button
          type="button"
          aria-label="Ajouter une chaise"
          disabled={value >= max}
          onClick={() => onChange(value + 1)}
        >
          +
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ détail d'une table */

const SHAPES: { id: TableShape; label: string }[] = [
  { id: "rect", label: "Rectangulaire" },
  { id: "round", label: "Ronde" },
];

export type TableChanges = { name?: string | null; seats?: number };

export function TableDetails({
  table,
  placement,
  camera,
  cameraOnline,
  events,
  now,
  servers,
  onService,
  onServer,
  onTable,
  onPlacement,
  onDelete,
}: {
  table: SalleTable;
  placement: TablePlacement;
  camera: SalleCamera | null;
  cameraOnline: boolean;
  events: SalleEvent[];
  now: number;
  servers: Server[];
  onService: (service: TableService | null) => void;
  /** Attribue la table à un serveur (null : sans serveur attitré). */
  onServer: (serverId: string | null) => void;
  onTable: (changes: TableChanges) => void;
  onPlacement: (changes: Partial<TablePlacement>) => void;
  onDelete: () => void;
}) {
  const service = table.service ?? {};
  const minutes = elapsedMinutes(table.occupiedSince, now);
  const patchService = (changes: TableService) => onService({ ...service, ...changes });
  const toggleStep = (step: ServiceStep) => patchService({ step: service.step === step ? undefined : step });
  const hasService = Object.values(service).some((value) => value !== undefined && value !== "");

  return (
    <>
      <Section
        title="En ce moment"
        hint={camera ? `Vue par la caméra « ${camera.name} »` : "Table sans caméra"}
      >
        <div className={styles.stats}>
          <div className={styles.stat}>
            <span className={styles.statLabel}>Occupation</span>
            <span className={styles.statValue}>{table.status === "occupied" ? "Occupée" : "Libre"}</span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>{table.status === "occupied" ? "Personnes" : "Couverts"}</span>
            <span className={styles.statValue}>
              {table.status === "occupied" ? table.people : (table.seats ?? "—")}
            </span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>Depuis</span>
            <span className={styles.statValue}>{minutes === null ? "—" : formatElapsed(minutes)}</span>
          </div>
        </div>
        {camera && !cameraOnline ? (
          <p className={styles.note}>
            La caméra est hors ligne : l&apos;occupation affichée peut être ancienne.
          </p>
        ) : null}
      </Section>

      <p className={styles.links}>
        <Link href="/dashboard/reservations">Réservations</Link>
        <Link href="/dashboard/serveurs">Serveurs et carrés</Link>
        {table.cameraId ? <Link href={cameraHref(table.id)}>Caméra</Link> : null}
      </p>

      <Section title="Service" hint="Effacé automatiquement quand la table se libère">
        <div className={styles.steps} role="group" aria-label="Étape du service">
          {STEPS.map((step) => (
            <button
              key={step.id}
              type="button"
              className={styles.step}
              data-status={step.id}
              aria-pressed={service.step === step.id}
              onClick={() => toggleStep(step.id)}
            >
              <span className={styles.stepDot} aria-hidden />
              {step.label}
            </button>
          ))}
        </div>
        <div className={styles.grid}>
          <Field
            label="Client"
            value={service.guest ?? ""}
            placeholder="Nom de la réservation"
            onCommit={(guest) => patchService({ guest })}
          />
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Serveur</span>
            <span className={styles.control}>
              <select
                className={styles.input}
                value={table.serverId ?? ""}
                disabled={servers.length === 0}
                onChange={(event) => onServer(event.currentTarget.value || null)}
              >
                <option value="">{servers.length === 0 ? "Aucun serveur enregistré" : "Sans serveur"}</option>
                {servers.map((server) => (
                  <option key={server.id} value={server.id}>
                    {server.name}
                  </option>
                ))}
              </select>
            </span>
          </label>
          <Field
            label="Dépense"
            type="number"
            suffix="€"
            value={service.spend === undefined ? "" : String(service.spend)}
            placeholder="0"
            onCommit={(spend) =>
              patchService({ spend: spend === "" ? undefined : Math.max(0, Number(spend)) })
            }
          />
          <Field
            label="Heure de réservation"
            type="time"
            value={service.reservedAt ?? ""}
            onCommit={(reservedAt) => patchService({ reservedAt: reservedAt || undefined })}
          />
          <Field
            label="Note"
            wide
            multiline
            value={service.note ?? ""}
            placeholder="Anniversaire, allergie, chaise haute…"
            onCommit={(note) => patchService({ note })}
          />
        </div>
        {hasService ? (
          <button type="button" className={styles.link} onClick={() => onService(null)}>
            Effacer les informations de service
          </button>
        ) : null}
      </Section>

      <Section title="La table" hint="Sur le plan">
        <div className={styles.grid}>
          <Field
            label="Nom"
            value={table.name ?? ""}
            placeholder={table.label}
            onCommit={(name) => onTable({ name: name || null })}
          />
          <Stepper
            label="Chaises"
            value={table.seats ?? 4}
            min={1}
            max={16}
            onChange={(seats) => onTable({ seats })}
          />
          <Choice
            label="Forme"
            value={placement.shape}
            options={SHAPES}
            onChange={(shape) => onPlacement({ shape })}
          />
          <div className={styles.field} role="group" aria-label="Couleur de repère">
            <span className={styles.fieldLabel}>Couleur de repère</span>
            <div className={styles.swatches}>
              <button
                type="button"
                className={styles.swatch}
                data-none
                aria-label="Aucune couleur"
                aria-pressed={placement.color === null}
                onClick={() => onPlacement({ color: null })}
              />
              {TABLE_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={styles.swatch}
                  style={{ background: color }}
                  aria-label={`Couleur ${color}`}
                  aria-pressed={placement.color === color}
                  onClick={() => onPlacement({ color })}
                />
              ))}
            </div>
          </div>
          <Field
            label="Largeur"
            type="number"
            value={String(Math.round(placement.width))}
            onCommit={(width) => onPlacement({ width: Number(width) })}
          />
          <Field
            label="Profondeur"
            type="number"
            value={String(Math.round(placement.height))}
            onCommit={(height) => onPlacement({ height: Number(height) })}
          />
        </div>
        {table.name ? (
          <p className={styles.note}>Nom d&apos;origine pour la caméra : {table.label}.</p>
        ) : null}
      </Section>

      <Section title="Activité récente">
        {events.length === 0 ? (
          <p className={styles.note}>Aucun mouvement récent sur cette table.</p>
        ) : (
          <ul className={styles.events}>
            {events.map((event) => (
              <li key={event.id} className={styles.event}>
                <span className={styles.eventTime}>{formatClock(event.createdAt)}</span>
                {describeEvent(event, tableName(table))}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Supprimer">
        {camera ? (
          <p className={styles.note}>
            Cette table est suivie par la caméra « {camera.name} » : elle se retire depuis la configuration de
            la caméra, pas depuis le plan.
          </p>
        ) : (
          <button type="button" className={styles.danger} onClick={onDelete}>
            Supprimer la table
          </button>
        )}
      </Section>
    </>
  );
}

export function TableBadge({ table }: { table: SalleTable }) {
  const status = displayStatus(table);
  return (
    <span className={styles.badge} data-status={status}>
      <span className={styles.stepDot} aria-hidden />
      {statusLabel(status)}
    </span>
  );
}

/* ------------------------------------------------------------------ détail d'un élément de décor */

const FLOOR_LABELS: Record<Floor, string> = { wood: "Parquet", tile: "Carrelage", plain: "Uni" };

export function ItemDetails({
  item,
  onChange,
  onDelete,
}: {
  item: PlanItem;
  onChange: (changes: Partial<PlanItem>) => void;
  onDelete: () => void;
}) {
  const hasText = item.kind === "bar" || item.kind === "label";
  return (
    <>
      <Section title={ITEM_LABELS[item.kind]} hint="Élément du plan">
        <div className={styles.grid}>
          {hasText ? (
            <Field
              label="Texte"
              wide
              value={item.label ?? ""}
              onCommit={(label) => onChange({ label: label || null })}
            />
          ) : null}
          {item.kind === "room" ? (
            <Choice
              label="Sol"
              value={item.floor ?? "plain"}
              options={FLOORS.map((floor) => ({ id: floor, label: FLOOR_LABELS[floor] }))}
              onChange={(floor) => onChange({ floor })}
            />
          ) : null}
          <Field
            label="Largeur"
            type="number"
            value={String(Math.round(item.width))}
            onCommit={(width) => onChange({ width: Number(width) })}
          />
          <Field
            label="Hauteur"
            type="number"
            value={String(Math.round(item.height))}
            onCommit={(height) => onChange({ height: Number(height) })}
          />
        </div>
        <button
          type="button"
          className={styles.link}
          onClick={() => onChange({ width: item.height, height: item.width })}
        >
          Pivoter d&apos;un quart de tour
        </button>
      </Section>
      <Section title="Supprimer">
        <button type="button" className={styles.danger} onClick={onDelete}>
          Supprimer cet élément
        </button>
      </Section>
    </>
  );
}
