"use client";

import {
  BellIcon,
  BellOffIcon,
  CameraIcon,
  CameraOffIcon,
  ClockIcon,
  UsersIcon,
  WifiIcon,
  WifiOffIcon,
} from "lucide-react";
import { useId } from "react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { CAMERA_OFFLINE_AFTER_MS, type SalleSnapshot, type SalleTable } from "@/lib/salle-types";

import { describeEvent, formatElapsed, formatTime } from "./format";
import { SalleProvider, useSalle, useSoundPreference } from "./salle-provider";
import { unlockAudio } from "./sound";
import { useNow } from "./use-now";
import { useSalleRealtime } from "./use-salle-realtime";

export function SalleLive({ restaurantId, initial }: { restaurantId: string; initial: SalleSnapshot }) {
  return (
    <SalleProvider initial={initial}>
      <SalleRealtime restaurantId={restaurantId} />
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CameraBanner />
          <div className="flex items-center gap-4">
            <ConnectionIndicator />
            <SoundToggle />
          </div>
        </div>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <TablesGrid />
          <EventLog />
        </div>
      </div>
    </SalleProvider>
  );
}

function SalleRealtime({ restaurantId }: { restaurantId: string }) {
  useSalleRealtime(restaurantId);
  return null;
}

function ConnectionIndicator() {
  const connection = useSalle((state) => state.connection);
  const live = connection === "live";
  const Icon = live ? WifiIcon : WifiOffIcon;
  return (
    <span
      className={cn("flex items-center gap-1.5 text-xs", live ? "text-muted-foreground" : "text-wg-red-700")}
      role="status"
    >
      <Icon className="size-3.5" aria-hidden />
      {live ? "Temps réel actif" : connection === "connecting" ? "Connexion…" : "Reconnexion…"}
    </span>
  );
}

function SoundToggle() {
  const id = useId();
  const { soundEnabled, setSoundEnabled } = useSoundPreference();
  const Icon = soundEnabled ? BellIcon : BellOffIcon;
  return (
    <label htmlFor={id} className="flex cursor-pointer items-center gap-2 text-sm">
      <Icon className="size-4 text-muted-foreground" aria-hidden />
      Son
      <Switch
        id={id}
        checked={soundEnabled}
        onCheckedChange={(checked) => {
          if (checked) unlockAudio();
          setSoundEnabled(checked);
        }}
        aria-label="Activer le son des notifications"
      />
    </label>
  );
}

function CameraBanner() {
  const cameras = useSalle((state) => state.cameras);
  const now = useNow(5000);
  const camera = cameras[0];

  if (!camera) {
    return (
      <Banner tone="warning" icon={CameraOffIcon} text="Aucune caméra n'est configurée pour ce restaurant." />
    );
  }
  if (!camera.lastSeenAt) {
    return <Banner tone="warning" icon={CameraOffIcon} text={`⚠️ ${camera.name} : jamais connectée`} />;
  }

  const silenceMs = now - new Date(camera.lastSeenAt).getTime();
  if (silenceMs > CAMERA_OFFLINE_AFTER_MS) {
    return (
      <Banner
        tone="warning"
        icon={CameraOffIcon}
        text={`⚠️ Caméra hors ligne depuis ${formatElapsed(camera.lastSeenAt, now)}`}
      />
    );
  }
  return <Banner tone="ok" icon={CameraIcon} text={`${camera.name} en ligne`} />;
}

function Banner({
  tone,
  icon: Icon,
  text,
}: {
  tone: "ok" | "warning";
  icon: typeof CameraIcon;
  text: string;
}) {
  return (
    <div
      role="status"
      className={cn(
        "flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium",
        tone === "ok"
          ? "border-wg-green-200 bg-wg-green-50 text-wg-green-800 dark:border-wg-green-800 dark:bg-wg-green-900/30 dark:text-wg-green-200"
          : "border-wg-orange-200 bg-wg-orange-50 text-wg-orange-800 dark:border-wg-orange-800 dark:bg-wg-orange-900/30 dark:text-wg-orange-200",
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      {text}
    </div>
  );
}

function TablesGrid() {
  const tables = useSalle((state) => state.tables);
  const now = useNow(1000);

  if (tables.length === 0) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          Aucune table n&apos;est encore déclarée pour ce restaurant.
        </CardContent>
      </Card>
    );
  }

  const occupied = tables.filter((table) => table.status === "occupied").length;

  return (
    <section aria-labelledby="plan-de-salle" className="flex flex-col gap-3">
      <h2 id="plan-de-salle" className="text-sm font-medium text-muted-foreground">
        {occupied} / {tables.length} tables occupées
      </h2>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {tables.map((table) => (
          <li key={table.id}>
            <TableCard table={table} now={now} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function TableCard({ table, now }: { table: SalleTable; now: number }) {
  const occupied = table.status === "occupied";
  return (
    <Card
      className={cn(
        "h-full gap-3 transition-colors",
        occupied
          ? "ring-2 ring-wg-red-400/70 dark:ring-wg-red-400/50"
          : "ring-1 ring-wg-green-300/70 dark:ring-wg-green-700/60",
      )}
    >
      <CardHeader>
        <CardTitle className="flex items-center justify-between text-lg">
          {table.label}
          <Badge
            className={cn(
              occupied
                ? "bg-wg-red-50 text-wg-red-700 dark:bg-wg-red-500/20 dark:text-wg-red-100"
                : "bg-wg-green-50 text-wg-green-700 dark:bg-wg-green-500/20 dark:text-wg-green-100",
            )}
          >
            <span aria-hidden>{occupied ? "🔴" : "🟢"}</span>
            {occupied ? "Occupée" : "Libre"}
          </Badge>
        </CardTitle>
        {table.seats ? <CardDescription>{table.seats} places</CardDescription> : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-1.5 text-sm">
        {occupied ? (
          <>
            <span className="flex items-center gap-1.5">
              <UsersIcon className="size-4 text-muted-foreground" aria-hidden />
              {table.people} {table.people > 1 ? "personnes" : "personne"}
            </span>
            {table.occupiedSince ? (
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <ClockIcon className="size-4" aria-hidden />
                Assise depuis {formatElapsed(table.occupiedSince, now)}
              </span>
            ) : null}
          </>
        ) : (
          <span className="text-muted-foreground">Disponible</span>
        )}
      </CardContent>
    </Card>
  );
}

function EventLog() {
  const events = useSalle((state) => state.events);
  const tables = useSalle((state) => state.tables);
  const labels = new Map(tables.map((table) => [table.id, table.label]));

  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle>Journal</CardTitle>
        <CardDescription>Les 20 derniers événements</CardDescription>
      </CardHeader>
      <CardContent>
        {events.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Aucun événement pour l&apos;instant.
          </p>
        ) : (
          <ol className="flex flex-col divide-y divide-border" aria-live="polite">
            {events.map((event) => (
              <li key={event.id} className="flex items-start justify-between gap-3 py-2 text-sm">
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden
                    className={cn(
                      "size-2 shrink-0 rounded-full",
                      event.type === "table_occupied"
                        ? "bg-wg-red-500"
                        : event.type === "table_freed"
                          ? "bg-wg-green-500"
                          : "bg-wg-purple-400",
                    )}
                  />
                  {describeEvent(event.type, labels.get(event.tableId) ?? "?", event.people)}
                </span>
                <time dateTime={event.createdAt} className="shrink-0 font-mono text-xs text-muted-foreground">
                  {formatTime(event.createdAt)}
                </time>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
