"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { advanceDemoCallAction } from "@/app/dashboard/agent/actions";
import { noticesAction } from "@/app/dashboard/notices-actions";
import { DEMO_CALL_PREFIX } from "@/lib/demo";
import {
  mergeNotices,
  type Notice,
  type NoticeKind,
  NOTICES_SOUND_KEY,
  NOTICES_TOGGLE_EVENT,
} from "@/lib/notice-types";
import { spokenTime, utcToZoned } from "@/lib/reservation-rules";

import { BellIcon, CalendarIcon, StarIcon, WaveIcon } from "./icons";
import styles from "./live-notices.module.css";

const REFRESH_MS = 5_000;
/** Le volet ouvert tout seul se referme au bout de ce délai, sauf pendant un appel en cours. */
const AUTO_CLOSE_MS = 10_000;
const MAX_KEPT = 20;
const SHOWN = 6;

const ICONS: Record<NoticeKind, typeof BellIcon> = {
  call: WaveIcon,
  reservation: CalendarIcon,
  review: StarIcon,
};

/* ------------------------------------------------------------------ son */

let audio: AudioContext | null = null;

/**
 * Petit carillon joué par le navigateur (aucun fichier son). Un appel sonne en quatre notes, le
 * reste en deux. Les navigateurs ne laissent sortir du son qu'après un premier clic sur la page.
 */
function chime(kind: NoticeKind) {
  if (typeof window === "undefined" || !("AudioContext" in window)) return;
  audio ??= new AudioContext();
  if (audio.state === "suspended") void audio.resume();
  const context = audio;
  const notes = kind === "call" ? [659, 880, 659, 880] : [880, 1175];
  notes.forEach((frequency, index) => {
    const start = context.currentTime + index * 0.19;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.16, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.17);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.19);
  });
}

function storedSound() {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(NOTICES_SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

/* ------------------------------------------------------------------ volet */

/**
 * Notifications du tableau de bord, visibles sur tous les onglets : une icône flottante sur le bord
 * droit, et un petit volet qui s'ouvre tout seul, avec un son, quand il se passe quelque chose
 * (l'agent vocal est en ligne avec un client, une réservation vient d'être prise, un avis arrive).
 * Le volet se referme seul ; l'icône garde le compte de ce qui n'a pas encore été vu.
 */
export function LiveNotices() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [open, setOpen] = useState(false);
  /** Le volet s'est ouvert tout seul (et non parce qu'on a cliqué sur l'icône). */
  const [auto, setAuto] = useState(false);
  const [unread, setUnread] = useState(0);
  const [sound, setSound] = useState(storedSound);
  const [announcement, setAnnouncement] = useState("");
  const soundRef = useRef(sound);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const panelId = useId();

  useEffect(() => {
    soundRef.current = sound;
  }, [sound]);

  useEffect(() => {
    let cursor: string | null = null;
    let stopped = false;
    let busy = false;
    const known = new Set<string>();

    const refresh = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const feed = await noticesAction(cursor);
        if (stopped) return;
        cursor = feed.cursor;
        // Un appel de démonstration en cours avance d'une réplique à chaque lecture, quel que soit l'onglet.
        const demo = feed.notices.find(
          (notice) => notice.live && notice.id.startsWith(`call:${DEMO_CALL_PREFIX}`),
        );
        if (demo) void advanceDemoCallAction(demo.id.slice("call:".length)).catch(() => undefined);
        // Nouveau : jamais vu, ou un appel qui vient de se terminer (son résultat mérite d'être annoncé).
        const fresh = feed.notices.filter((notice) => {
          const key = `${notice.id}:${notice.live ? "live" : "done"}`;
          if (known.has(key)) return false;
          known.add(key);
          return true;
        });
        setNotices((previous) => mergeNotices(previous, feed.notices, MAX_KEPT));
        const first = fresh[0];
        if (!first) return;

        setUnread((count) => count + fresh.length);
        setAnnouncement(`${first.title}. ${first.body}`);
        setOpen(true);
        setAuto(true);
        if (soundRef.current)
          chime(fresh.some((notice) => notice.kind === "call" && notice.live) ? "call" : first.kind);
        if (closeTimer.current) clearTimeout(closeTimer.current);
        // Pendant un appel, le volet reste ouvert : on y suit la conversation.
        closeTimer.current = feed.notices.some((notice) => notice.live)
          ? null
          : setTimeout(() => setOpen(false), AUTO_CLOSE_MS);
      } catch {
        // Lecture manquée (réseau, session expirée) : on réessaie au tour suivant.
      } finally {
        busy = false;
      }
    };

    void refresh();
    const interval = setInterval(() => void refresh(), REFRESH_MS);
    return () => {
      stopped = true;
      clearInterval(interval);
      if (closeTimer.current) clearTimeout(closeTimer.current);
    };
  }, []);

  /** Ouverture ou fermeture à la main : ce qui était affiché est considéré comme vu. */
  const toggle = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = null;
    setUnread(0);
    setAuto(false);
    setOpen((current) => !shown || !current);
  };

  useEffect(() => {
    // La cloche de la barre du haut ouvre le même volet.
    const onToggle = () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
      closeTimer.current = null;
      setUnread(0);
      setAuto(false);
      setOpen((current) => !current);
    };
    window.addEventListener(NOTICES_TOGGLE_EVENT, onToggle);
    return () => window.removeEventListener(NOTICES_TOGGLE_EVENT, onToggle);
  }, []);

  const toggleSound = () => {
    const next = !sound;
    setSound(next);
    try {
      window.localStorage.setItem(NOTICES_SOUND_KEY, next ? "on" : "off");
    } catch {
      // Stockage indisponible : le choix vaut pour cette page seulement.
    }
    // Rallumer le son le fait entendre : on sait tout de suite s'il passe.
    if (next) chime("reservation");
  };

  const hasLive = notices.some((notice) => notice.live);
  // Sur la page de l'agent vocal, l'appel est déjà à l'écran : le volet ne s'y ouvre pas tout seul,
  // il recouvrirait le bouton « Reprendre l'appel ». L'icône et le son préviennent quand même.
  const onAgentPage = usePathname().startsWith("/dashboard/agent");
  const shown = open && !(auto && onAgentPage);

  return (
    <div className={styles.dock}>
      <button
        type="button"
        className={styles.tab}
        data-live={hasLive || undefined}
        aria-expanded={shown}
        aria-controls={panelId}
        aria-label={
          unread > 0
            ? `Notifications : ${unread} nouvelle${unread > 1 ? "s" : ""}`
            : hasLive
              ? "Notifications : un appel est en cours"
              : "Notifications"
        }
        onClick={toggle}
      >
        <BellIcon />
        {unread > 0 ? (
          <span className={styles.count} aria-hidden>
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </button>

      {shown ? (
        <section id={panelId} className={styles.panel} aria-label="Notifications">
          <header className={styles.head}>
            <h2 className={styles.title}>Notifications</h2>
            <button type="button" className={styles.sound} aria-pressed={sound} onClick={toggleSound}>
              {sound ? "Son activé" : "Son coupé"}
            </button>
            <button
              type="button"
              className={styles.close}
              aria-label="Fermer les notifications"
              onClick={toggle}
            >
              ×
            </button>
          </header>

          {notices.length === 0 ? (
            <p className={styles.empty}>
              Rien pour l&apos;instant. Ce volet s&apos;ouvrira tout seul dès que l&apos;agent vocal décroche,
              qu&apos;une réservation est prise ou qu&apos;un avis arrive.
            </p>
          ) : (
            <ul className={styles.list}>
              {notices.slice(0, SHOWN).map((notice) => {
                const Icon = ICONS[notice.kind];
                return (
                  <li key={notice.id}>
                    <Link
                      href={notice.href}
                      className={styles.item}
                      data-live={notice.live || undefined}
                      onClick={() => setOpen(false)}
                    >
                      <span className={styles.icon} aria-hidden>
                        <Icon />
                      </span>
                      <span className={styles.text}>
                        <span className={styles.itemTitle}>
                          {notice.title}
                          {notice.live ? <span className={styles.liveTag}>En direct</span> : null}
                        </span>
                        <span className={styles.body}>{notice.body}</span>
                        <span className={styles.time}>
                          {notice.live ? "Depuis " : ""}
                          {spokenTime(utcToZoned(new Date(notice.at)).time)}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : null}

      <p className={styles.visuallyHidden} role="status" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}
