"use client";

import {
  ActionButton,
  Badge,
  Divider,
  SideNav,
  SideNavHeader,
  SideNavItem,
  SideNavItemContent,
  SideNavItemLink,
  SideNavPanel,
  SideNavPanelContext,
  SideNavSection,
  Skeleton,
  StatusLight,
  Text,
  Tooltip,
  TooltipTrigger,
} from "@react-spectrum/s2";
import CallCenterIcon from "@react-spectrum/s2/icons/CallCenter";
import GiftIcon from "@react-spectrum/s2/icons/Gift";
import HomeIcon from "@react-spectrum/s2/icons/Home";
import LeaveIcon from "@react-spectrum/s2/icons/Leave";
import StarIcon from "@react-spectrum/s2/icons/Star";
import VideoIcon from "@react-spectrum/s2/icons/Video";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { usePathname } from "next/navigation";
import { createContext, type ReactNode, use, useEffect, useState } from "react";

import { signOutAction } from "@/app/(auth)/actions";
import { useIsMobile } from "@/hooks/use-mobile";
import { subscribeSalle } from "@/lib/salle-stream";
import { CAMERA_OFFLINE_AFTER_MS, type SalleSnapshot, type TableStatusValue } from "@/lib/salle-types";

/* ------------------------------------------------------------------ données */

export type SidebarData = {
  email: string;
  restaurant: { id: string; name: string; role: "owner" | "staff" } | null;
  generatedAt: string;
  tables: { id: string; status: TableStatusValue }[];
  cameras: { id: string; lastSeenAt: string | null }[];
};

type SalleSummary = { occupied: number; total: number; camerasOnline: number; camerasTotal: number };

const SummaryContext = createContext<SalleSummary | null>(null);

/** État de la salle tenu à jour en direct (connexion temps réel partagée avec la page Salle). */
function SalleSummaryProvider({ data, children }: { data: SidebarData; children: ReactNode }) {
  const restaurantId = data.restaurant?.id ?? null;
  const [tables, setTables] = useState(() => new Map(data.tables.map((table) => [table.id, table.status])));
  const [cameras, setCameras] = useState(
    () => new Map(data.cameras.map((camera) => [camera.id, camera.lastSeenAt])),
  );
  // Démarre à l'heure du serveur : même rendu côté serveur et à l'hydratation.
  const [now, setNow] = useState(() => new Date(data.generatedAt).getTime());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!restaurantId) return;
    const resync = async () => {
      const response = await fetch(`/api/salle/snapshot?restaurant=${encodeURIComponent(restaurantId)}`, {
        cache: "no-store",
      });
      if (!response.ok) return;
      const snapshot = (await response.json()) as SalleSnapshot;
      setTables(new Map(snapshot.tables.map((table) => [table.id, table.status])));
      setCameras(new Map(snapshot.cameras.map((camera) => [camera.id, camera.lastSeenAt])));
    };
    return subscribeSalle(restaurantId, {
      onReady: (reconnected) => {
        if (reconnected) void resync();
      },
      onMessage: (message) => {
        if (message.kind === "status") {
          setTables((previous) => new Map(previous).set(message.data.tableId, message.data.status));
        } else if (message.kind === "camera") {
          setCameras((previous) => new Map(previous).set(message.data.id, message.data.lastSeenAt));
        }
      },
    });
  }, [restaurantId]);

  const summary: SalleSummary = {
    occupied: [...tables.values()].filter((status) => status === "occupied").length,
    total: tables.size,
    camerasOnline: [...cameras.values()].filter(
      (lastSeenAt) => lastSeenAt !== null && now - new Date(lastSeenAt).getTime() <= CAMERA_OFFLINE_AFTER_MS,
    ).length,
    camerasTotal: cameras.size,
  };

  return <SummaryContext value={summary}>{children}</SummaryContext>;
}

/* ------------------------------------------------------------------ éléments */

const ROLE_LABEL = { owner: "Propriétaire", staff: "Équipe" } as const;

const UPCOMING = [
  { label: "Réceptionniste IA", icon: CallCenterIcon },
  { label: "Avis Google", icon: StarIcon },
  { label: "Fidélité", icon: GiftIcon },
] as const;

const monogram = style<{ variant: "accent" | "neutral" }>({
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
  size: 32,
  borderRadius: "default",
  font: "title-sm",
  backgroundColor: { variant: { accent: "accent", neutral: "gray-200" } },
  color: { variant: { accent: "white", neutral: "neutral" } },
});

function useIsCollapsed() {
  return use(SideNavPanelContext).isCollapsed ?? false;
}

/** Restaurant en cours (le contexte de travail), puis le rôle de la personne connectée. */
function RestaurantHeader({ data }: { data: SidebarData | null }) {
  const collapsed = useIsCollapsed();
  const name = data?.restaurant?.name ?? (data ? "Restaurant SaaS" : "Chargement");
  const subtitle = data?.restaurant
    ? ROLE_LABEL[data.restaurant.role]
    : data
      ? "Aucun restaurant rattaché"
      : "Chargement";

  return (
    <div
      className={style({
        display: "flex",
        alignItems: "center",
        gap: 12,
        paddingX: 4,
        paddingTop: 8,
        paddingBottom: 16,
      })}
    >
      <span aria-hidden className={monogram({ variant: "accent" })}>
        {name.charAt(0).toUpperCase()}
      </span>
      {collapsed ? (
        <span className="visually-hidden">{name}</span>
      ) : (
        <Skeleton isLoading={!data}>
          <div className={style({ display: "flex", flexDirection: "column", minWidth: 0 })}>
            <Text styles={style({ font: "title", truncate: true })}>{name}</Text>
            <Text styles={style({ font: "detail-sm", color: "neutral-subdued", truncate: true })}>
              {subtitle}
            </Text>
          </div>
        </Skeleton>
      )}
    </div>
  );
}

/** Tables occupées sur le total, en direct (lu aussi par les lecteurs d'écran). */
function OccupancyBadge() {
  const summary = use(SummaryContext);
  if (!summary || summary.total === 0) return null;
  return (
    <Badge
      size="S"
      fillStyle="subtle"
      variant={summary.occupied > 0 ? "negative" : "positive"}
      styles={style({ gridArea: "actions", marginEnd: 4 })}
    >
      <span aria-hidden>
        {summary.occupied}/{summary.total}
      </span>
      <span className="visually-hidden">
        {summary.occupied} tables occupées sur {summary.total}
      </span>
    </Badge>
  );
}

/** État des caméras : vert si toutes émettent, orange dès qu'une se tait. */
function CameraStatus() {
  const summary = use(SummaryContext);
  const collapsed = useIsCollapsed();
  if (!summary || summary.camerasTotal === 0) return null;

  const offline = summary.camerasTotal - summary.camerasOnline;
  const label =
    offline === 0
      ? `${summary.camerasOnline} caméra${summary.camerasOnline > 1 ? "s" : ""} sur ${summary.camerasTotal} en ligne`
      : `${offline} caméra${offline > 1 ? "s" : ""} hors ligne`;

  return (
    <div className={style({ paddingX: 4, paddingY: 4 })}>
      <StatusLight
        role="status"
        variant={offline === 0 ? "positive" : "notice"}
        aria-label={collapsed ? label : undefined}
      >
        {collapsed ? undefined : label}
      </StatusLight>
    </div>
  );
}

function Account({ email }: { email: string | null }) {
  const collapsed = useIsCollapsed();
  return (
    <div
      className={style({
        display: "flex",
        alignItems: "center",
        gap: 8,
        paddingX: 4,
        flexDirection: { default: "row", isCollapsed: "column" },
      })({ isCollapsed: collapsed })}
    >
      <span aria-hidden className={monogram({ variant: "neutral" })}>
        {email ? email.charAt(0).toUpperCase() : ""}
      </span>
      {collapsed ? null : (
        <Skeleton isLoading={!email}>
          <Text styles={style({ font: "ui-sm", truncate: true, flexGrow: 1, minWidth: 0 })}>
            {email ?? "chargement@exemple.fr"}
          </Text>
        </Skeleton>
      )}
      <form action={signOutAction}>
        <TooltipTrigger placement="end">
          <ActionButton type="submit" isQuiet aria-label="Se déconnecter">
            <LeaveIcon />
          </ActionButton>
          <Tooltip>Se déconnecter</Tooltip>
        </TooltipTrigger>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------------ barre latérale */

function SidebarShell({ data }: { data: SidebarData | null }) {
  const pathname = usePathname();
  const isMobile = useIsMobile();
  // Repliée par défaut sur mobile ; ensuite, c'est le choix de la personne qui compte.
  const [userCollapsed, setUserCollapsed] = useState<boolean | null>(null);
  const isCollapsed = userCollapsed ?? isMobile;

  // Raccourci clavier Ctrl+B (⌘B sur Mac) pour replier ou déplier la barre.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "b" && (event.ctrlKey || event.metaKey) && !event.altKey) {
        event.preventDefault();
        setUserCollapsed(!isCollapsed);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isCollapsed]);

  return (
    <aside
      className={style({
        display: "flex",
        flexShrink: 0,
        height: "full",
        boxSizing: "border-box",
        padding: 8,
      })}
    >
      <SideNavPanel
        aria-label="Barre latérale"
        isCollapsed={isCollapsed}
        onCollapsedChange={setUserCollapsed}
        styles={style({ width: 248 })}
      >
        <RestaurantHeader data={data} />

        <SideNav aria-label="Navigation principale" selectedRoute={pathname}>
          <SideNavSection>
            <SideNavHeader>Service</SideNavHeader>
            <SideNavItem id="overview" textValue="Vue d'ensemble" href="/dashboard">
              <SideNavItemContent>
                <SideNavItemLink>
                  <HomeIcon />
                  <Text>Vue d&apos;ensemble</Text>
                </SideNavItemLink>
              </SideNavItemContent>
            </SideNavItem>
            <SideNavItem id="salle" textValue="Salle en direct" href="/dashboard/salle">
              <SideNavItemContent>
                <SideNavItemLink>
                  <VideoIcon />
                  <Text>Salle en direct</Text>
                </SideNavItemLink>
                <OccupancyBadge />
              </SideNavItemContent>
            </SideNavItem>
          </SideNavSection>

          {/* Modules à venir : visibles pour annoncer la suite, mais désactivés (ni clic ni focus). */}
          <SideNavSection>
            <SideNavHeader>Bientôt disponible</SideNavHeader>
            {UPCOMING.map((item) => (
              <SideNavItem key={item.label} id={item.label} textValue={item.label} isDisabled>
                <SideNavItemContent>
                  <item.icon />
                  <Text>{item.label}</Text>
                </SideNavItemContent>
              </SideNavItem>
            ))}
          </SideNavSection>
        </SideNav>

        <div className={style({ display: "flex", flexDirection: "column", gap: 4, marginTop: 8 })}>
          <CameraStatus />
          <Divider size="S" />
          <Account email={data?.email ?? null} />
        </div>
      </SideNavPanel>
    </aside>
  );
}

/** Barre latérale du tableau de bord. `data` vaut null pendant le chargement de la session. */
export function AppSidebar({ data }: { data: SidebarData | null }) {
  if (!data) return <SidebarShell data={null} />;
  return (
    <SalleSummaryProvider data={data}>
      <SidebarShell data={data} />
    </SalleSummaryProvider>
  );
}
