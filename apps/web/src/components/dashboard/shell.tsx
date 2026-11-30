"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ComponentType, type ReactNode, type SVGProps, useEffect, useState, Suspense } from "react";
import { Button, Menu, MenuItem, MenuTrigger, Popover } from "react-aria-components";

import { signOutAction } from "@/app/(auth)/actions";
import { NOTICES_TOGGLE_EVENT } from "@/lib/notice-types";
import { subscribeSalle } from "@/lib/salle-stream";
import { CAMERA_OFFLINE_AFTER_MS } from "@/lib/salle-types";

import {
  BellIcon,
  CalendarIcon,
  CameraIcon,
  ChartIcon,
  HomeIcon,
  LogoIcon,
  LogoutIcon,
  ServeIcon,
  SettingsIcon,
  UsersIcon,
  VideoIcon,
  WaveIcon,
} from "./icons";
import styles from "./shell.module.css";

export const APP_NAME = "Magic Fork";

/* ------------------------------------------------------------------ barre latérale */

type NavEntry = { label: string; icon: ComponentType<SVGProps<SVGSVGElement>>; href: string };

// Le service d'abord (ce qu'on regarde pendant le coup de feu), puis l'équipe, les clients et le bilan.
const NAV: NavEntry[] = [
  { label: "En direct", icon: HomeIcon, href: "/dashboard" },
  { label: "Caméra", icon: VideoIcon, href: "/dashboard/salle" },
  { label: "Réservations", icon: CalendarIcon, href: "/dashboard/reservations" },
  { label: "Agent vocal", icon: WaveIcon, href: "/dashboard/agent" },
  { label: "Serveurs", icon: ServeIcon, href: "/dashboard/serveurs" },
  { label: "Clients", icon: UsersIcon, href: "/dashboard/clients" },
  { label: "Rapports", icon: ChartIcon, href: "/dashboard/rapports" },
];

const SETTINGS: NavEntry = { label: "Réglages", icon: SettingsIcon, href: "/dashboard/reglages" };

/** « En direct » n'est actif que sur sa page ; les autres entrées le sont aussi sur leurs sous-pages. */
function isActive(pathname: string, href: string) {
  return href === "/dashboard" ? pathname === href : pathname.startsWith(href);
}

function NavLink({ entry, pathname }: { entry: NavEntry; pathname: string }) {
  const active = isActive(pathname, entry.href);
  return (
    <Link
      href={entry.href}
      aria-current={active ? "page" : undefined}
      className={`${styles.navItem} ${active ? styles.navItemActive : ""}`}
    >
      <span className={styles.navIcon}>
        <entry.icon />
      </span>
      <span className={styles.navLabel}>{entry.label}</span>
    </Link>
  );
}

/**
 * Barre latérale compacte : la marque, la navigation (icône au centre, nom dessous : lisible et
 * facile à toucher sur une tablette), les réglages à part en bas, puis le compte (`account`, rendu
 * en streaming).
 */
function NavItems({ pathname }: { pathname: string }) {
  return (
    <ul className={styles.navList}>
      {NAV.map((entry) => (
        <li key={entry.href}>
          <NavLink entry={entry} pathname={pathname} />
        </li>
      ))}
      <li className={styles.navLast}>
        <NavLink entry={SETTINGS} pathname={pathname} />
      </li>
    </ul>
  );
}

/** La navigation avec la page courante mise en avant (l'adresse n'est connue qu'à l'affichage). */
function CurrentNav() {
  return <NavItems pathname={usePathname()} />;
}

export function Sidebar({ account }: { account: ReactNode }) {
  return (
    <aside className={styles.sidebar} aria-label="Barre latérale">
      <Link href="/dashboard" className={styles.brand} aria-label={`${APP_NAME}, accueil`}>
        <LogoIcon />
        <span className={styles.wordmark}>{APP_NAME}</span>
      </Link>

      <nav className={styles.nav} aria-label="Navigation principale">
        {/* En attendant l'adresse : les mêmes entrées, sans page courante. */}
        <Suspense fallback={<NavItems pathname="" />}>
          <CurrentNav />
        </Suspense>
      </nav>

      <div className={styles.sidebarFoot}>{account}</div>
    </aside>
  );
}

/** Carte du compte en bas de la barre latérale : restaurant, e-mail, et le menu de déconnexion. */
export function AccountCard({ restaurant, email }: { restaurant: string | null; email: string | null }) {
  const name = restaurant ?? (email ? "Aucun restaurant" : "");
  return (
    <MenuTrigger>
      <Button className={styles.account} aria-label={`Mon compte${name ? ` : ${name}` : ""}`}>
        <span className={styles.monogram} aria-hidden>
          {(restaurant ?? email ?? "").charAt(0).toUpperCase()}
        </span>
      </Button>
      <Popover placement="end bottom" offset={10} className={styles.popover}>
        <div className={styles.accountText}>
          <span className={styles.accountName}>{name}</span>
          <span className={styles.accountEmail}>{email ?? ""}</span>
        </div>
        <Menu
          aria-label="Mon compte"
          className={styles.menu}
          onAction={(key) => {
            if (key === "signout") void signOutAction();
          }}
        >
          <MenuItem id="signout" className={styles.menuItem}>
            <LogoutIcon />
            Se déconnecter
          </MenuItem>
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}

/* ------------------------------------------------------------------ barre du haut */

export type TopbarData = {
  restaurantId: string | null;
  /** Heure du serveur au rendu : point de départ de l'horloge (même texte au rendu serveur et à l'hydratation). */
  generatedAt: string;
  cameras: { id: string; lastSeenAt: string | null }[];
  /** L'agent vocal peut-il répondre au téléphone ? (clés renseignées côté serveur) */
  agent: "active" | "setup";
};

const clockFormatter = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Europe/Paris",
});

/** « 20 h 14 » et le service en cours à cette heure-là. */
function describeService(now: number) {
  const parts = clockFormatter.formatToParts(new Date(now));
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  const minute = parts.find((part) => part.type === "minute")?.value ?? "00";
  const label =
    hour >= 11 && hour < 15 ? "Déjeuner en cours" : hour >= 18 ? "Dîner en cours" : "Hors service";
  return { time: `${hour} h ${minute}`, label, active: label !== "Hors service" };
}

/** Horloge et état des caméras, tenus à jour en direct (connexion temps réel partagée avec la page). */
function useLiveStatus(data: TopbarData | null) {
  const restaurantId = data?.restaurantId ?? null;
  const [now, setNow] = useState(() => (data ? new Date(data.generatedAt).getTime() : 0));
  const [cameras, setCameras] = useState(
    () => new Map(data?.cameras.map((camera) => [camera.id, camera.lastSeenAt]) ?? []),
  );

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!restaurantId) return;
    return subscribeSalle(restaurantId, {
      onMessage: (message) => {
        if (message.kind === "camera") {
          setCameras((previous) => new Map(previous).set(message.data.id, message.data.lastSeenAt));
        }
      },
    });
  }, [restaurantId]);

  const online = [...cameras.values()].filter(
    (lastSeenAt) => lastSeenAt !== null && now - new Date(lastSeenAt).getTime() <= CAMERA_OFFLINE_AFTER_MS,
  ).length;

  return { now, camerasTotal: cameras.size, camerasOnline: online };
}

/** Barre du haut. `data` vaut null pendant le chargement de la session. */
export function Topbar({ data }: { data: TopbarData | null }) {
  const { now, camerasTotal, camerasOnline } = useLiveStatus(data);
  const service = data ? describeService(now) : null;
  const cameraState = camerasTotal === 0 ? "none" : camerasOnline === camerasTotal ? "online" : "offline";
  const cameraLabel =
    cameraState === "none"
      ? "Aucune caméra"
      : cameraState === "online"
        ? "Caméra en ligne"
        : "Caméra hors ligne";

  return (
    <header className={styles.topbar}>
      {service ? (
        <div className={`${styles.service} ${service.active ? "" : styles.serviceIdle}`} role="status">
          <span className={styles.serviceDot} aria-hidden />
          <span>
            {service.label}
            <span className={styles.serviceSep} aria-hidden>
              {" · "}
            </span>
            <span className={styles.serviceTime}>{service.time}</span>
          </span>
        </div>
      ) : null}

      <div className={styles.spacer} />

      <Link href="/dashboard/salle" className={styles.statusPill} data-state={cameraState}>
        <CameraIcon />
        {cameraLabel}
      </Link>
      <Link
        href="/dashboard/agent"
        className={styles.statusPill}
        data-state={data?.agent === "active" ? "online" : "none"}
      >
        <WaveIcon />
        {data?.agent === "active" ? "Agent vocal actif" : "Agent vocal à configurer"}
      </Link>
      <button
        type="button"
        aria-label="Notifications"
        className={styles.bell}
        onClick={() => window.dispatchEvent(new Event(NOTICES_TOGGLE_EVENT))}
      >
        <BellIcon />
      </button>
    </header>
  );
}
