"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState, useTransition } from "react";

import { sendSimulatedMessageAction, type SimulatorReply, startSimulatedCallAction } from "./actions";
import styles from "./agent.module.css";

type Line = { role: "caller" | "agent"; text: string };

const EVENT_LABELS: Record<string, string> = {
  reservation_created: "Réservation enregistrée",
  reservation_cancelled: "Réservation annulée",
  transfer: "Transfert vers l'équipe",
  end_call: "L'agent a raccroché",
};

/** Lit une réponse à voix haute avec la synthèse vocale du navigateur (voix française si disponible). */
function speak(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "fr-FR";
  window.speechSynthesis.speak(utterance);
}

/**
 * Simulateur d'appel : on écrit ce que dirait l'appelant, l'agent répond comme au téléphone.
 * Sans clé d'API, l'agent répond qu'il n'est pas configuré.
 */
export function CallSimulator({ configured }: { configured: boolean }) {
  const router = useRouter();
  const [callId, setCallId] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [events, setEvents] = useState<string[]>([]);
  const [ended, setEnded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [voice, setVoice] = useState(false);
  const [pending, startTransition] = useTransition();
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [lines, pending]);

  const receive = (result: SimulatorReply) => {
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    setCallId(result.callId);
    setLines((previous) => [...previous, { role: "agent", text: result.reply }]);
    setEvents((previous) => [...previous, ...result.events.filter((event) => !previous.includes(event))]);
    setEnded(result.ended);
    if (voice) speak(result.reply);
    // Une réservation prise ou annulée doit apparaître dans le reste du tableau de bord.
    if (result.events.length > 0) router.refresh();
  };

  const start = () =>
    startTransition(async () => {
      setLines([]);
      setEvents([]);
      setEnded(false);
      receive(await startSimulatedCallAction());
    });

  const send = (event: FormEvent) => {
    event.preventDefault();
    const said = text.trim();
    if (!said || !callId || ended || pending) return;
    setText("");
    setLines((previous) => [...previous, { role: "caller", text: said }]);
    startTransition(async () => receive(await sendSimulatedMessageAction({ callId, text: said })));
  };

  return (
    <div className={styles.simulator}>
      <div ref={logRef} className={`${styles.transcript} ${styles.transcriptFixed}`} aria-live="polite">
        {lines.length === 0 ? (
          <p className={styles.muted}>
            {configured
              ? "Lancez un appel de test, puis écrivez ce que dirait un client : « Bonjour, je voudrais une table pour quatre demain soir à vingt heures »."
              : "La clé de l'API Anthropic n'est pas encore renseignée : l'agent ne peut pas répondre. Voir « Mise en service »."}
          </p>
        ) : (
          lines.map((line, index) => (
            <p key={index} className={styles.bubble} data-role={line.role}>
              <span className={styles.bubbleRole}>{line.role === "agent" ? "Agent" : "Vous"}</span>
              {line.text}
            </p>
          ))
        )}
        {pending && lines.length > 0 ? <p className={styles.muted}>L&apos;agent répond…</p> : null}
      </div>

      {events.length > 0 ? (
        <ul className={styles.events}>
          {events.map((event) => (
            <li key={event} className={styles.chip} data-tone="ok">
              {EVENT_LABELS[event] ?? event}
            </li>
          ))}
        </ul>
      ) : null}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}

      {callId && !ended ? (
        <form className={styles.composer} onSubmit={send}>
          <input
            className={styles.input}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Ce que dit l'appelant…"
            aria-label="Ce que dit l'appelant"
            maxLength={500}
            autoFocus
          />
          <button
            type="submit"
            className={`${styles.button} ${styles.buttonPrimary}`}
            disabled={pending || !text.trim()}
          >
            Envoyer
          </button>
        </form>
      ) : (
        <div className={styles.composer}>
          <button
            type="button"
            className={`${styles.button} ${styles.buttonPrimary}`}
            disabled={pending}
            onClick={start}
          >
            {lines.length > 0 ? "Nouvel appel de test" : "Lancer un appel de test"}
          </button>
          <label className={styles.checkbox}>
            <input type="checkbox" checked={voice} onChange={(event) => setVoice(event.target.checked)} />
            Lire les réponses à voix haute
          </label>
        </div>
      )}
    </div>
  );
}
