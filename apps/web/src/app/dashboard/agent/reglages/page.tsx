import type { Metadata } from "next";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";

import { PageLoading } from "@/components/dashboard/page-loading";
import { env } from "@/lib/env";
import { describeHours } from "@/lib/reservation-rules";
import { getAgentRestaurant } from "@/lib/reservations";
import { getUserRestaurant } from "@/lib/salle";
import { requireUser } from "@/lib/session";

import styles from "../agent.module.css";
import { CallSimulator } from "../call-simulator";
import { CopyField } from "../copy-field";
import { NumbersForm } from "../numbers-form";
import { agentSetup } from "../setup";

export const metadata: Metadata = { title: "Réglages de l'agent vocal" };

type SetupStep = { done: boolean; title: string; body: ReactNode };

function Steps({ steps }: { steps: SetupStep[] }) {
  const next = steps.findIndex((step) => !step.done);
  return (
    <ol className={styles.steps}>
      {steps.map((step, index) => (
        <li
          key={step.title}
          className={styles.step}
          data-done={step.done || undefined}
          data-next={index === next || undefined}
        >
          <span className={styles.stepNode} aria-hidden>
            {step.done ? "✓" : index + 1}
          </span>
          <div>
            <p className={styles.stepTitle}>
              {step.title}
              <span className={styles.visuallyHidden}>{step.done ? " (fait)" : " (à faire)"}</span>
            </p>
            <div className={styles.muted}>{step.body}</div>
          </div>
        </li>
      ))}
    </ol>
  );
}

const Code = ({ children }: { children: ReactNode }) => <code className={styles.code}>{children}</code>;

async function Settings() {
  const user = await requireUser();
  const membership = await getUserRestaurant(user.id);
  const restaurant = membership ? await getAgentRestaurant(membership.id) : null;
  if (!restaurant) return <p className={styles.muted}>Aucun restaurant rattaché à votre compte.</p>;

  const staffPhone = restaurant.settings.staffPhone;
  const setup = agentSetup(staffPhone);
  const baseUrl = env.PUBLIC_APP_URL ?? "https://votre-adresse-publique";

  const steps: SetupStep[] = [
    {
      done: setup.steps.apiKey,
      title: "Clé de l'API Anthropic",
      body: (
        <>
          Variable <Code>ANTHROPIC_API_KEY</Code> dans <Code>apps/web/.env.local</Code> : c&apos;est elle qui
          fait parler l&apos;agent.
        </>
      ),
    },
    {
      done: setup.steps.twilio,
      title: "Compte Twilio et numéro de téléphone",
      body: (
        <>
          Variables <Code>TWILIO_ACCOUNT_SID</Code> et <Code>TWILIO_AUTH_TOKEN</Code> : elles prouvent que les
          appels viennent de Twilio et permettent de transférer un appel en cours.
        </>
      ),
    },
    {
      done: setup.steps.publicUrl,
      title: "Adresse publique de l'application",
      body: (
        <>
          Variable <Code>PUBLIC_APP_URL</Code> : l&apos;adresse par laquelle Twilio joint ce serveur.
        </>
      ),
    },
    {
      done: setup.steps.webhooks,
      title: "Webhooks du numéro Twilio",
      body: (
        <>
          À coller dans les réglages du numéro, méthode POST.
          <CopyField label="Un appel arrive" value={`${baseUrl}/api/voice/incoming`} />
          <CopyField label="L'état change" value={`${baseUrl}/api/voice/status`} />
        </>
      ),
    },
    {
      done: setup.steps.staffPhone,
      title: "Numéro de l'équipe",
      body: "Pour qu'une vraie personne puisse reprendre un appel. Il se renseigne dans « Numéros ».",
    },
  ];

  return (
    <div className={styles.grid}>
      <div className={styles.stack}>
        <section className={styles.panel}>
          <header className={styles.panelHead}>
            <h2 className={styles.panelTitle}>Mise en service</h2>
            <span className={styles.chip} data-tone={setup.ready ? "ok" : "warn"}>
              {setup.ready ? "En service" : "À configurer"}
            </span>
          </header>
          <div className={styles.progress}>
            <span
              className={styles.progressTrack}
              role="progressbar"
              aria-label="Étapes de mise en service faites"
              aria-valuemin={0}
              aria-valuemax={setup.total}
              aria-valuenow={setup.done}
            >
              <span
                className={styles.progressFill}
                style={{ width: `${(setup.done / setup.total) * 100}%` }}
              />
            </span>
            {setup.done} / {setup.total}
          </div>
          <Steps steps={steps} />
        </section>
      </div>

      <div className={styles.stack}>
        <section className={styles.panel}>
          <header className={styles.panelHead}>
            <h2 className={styles.panelTitle}>Numéros</h2>
          </header>
          <div className={styles.panelBody}>
            <NumbersForm phoneNumber={restaurant.phoneNumber} staffPhone={staffPhone ?? null} />
          </div>
        </section>

        <section className={styles.panel}>
          <header className={styles.panelHead}>
            <h2 className={styles.panelTitle}>Ce que sait l&apos;agent</h2>
          </header>
          <dl className={styles.facts}>
            <div className={styles.fact}>
              <dt>Restaurant</dt>
              <dd>{restaurant.name}</dd>
            </div>
            <div className={styles.fact}>
              <dt>Durée d&apos;une réservation</dt>
              <dd>{restaurant.settings.reservationDurationMin} minutes</dd>
            </div>
            <div className={styles.fact} data-wide>
              <dt>Services</dt>
              <dd>{describeHours(restaurant.settings)}</dd>
            </div>
            <div className={styles.fact} data-wide>
              <dt>Grandes tablées</dt>
              <dd>
                Au-delà de {restaurant.settings.maxPartySize} personnes, il passe la main à l&apos;équipe.
              </dd>
            </div>
          </dl>
        </section>

        <section className={styles.panel}>
          <header className={styles.panelHead}>
            <h2 className={styles.panelTitle}>Essai sans téléphone</h2>
            <span className={styles.muted}>La même conversation, par écrit</span>
          </header>
          <div className={styles.panelBody}>
            <CallSimulator configured={setup.steps.apiKey} />
          </div>
        </section>
      </div>
    </div>
  );
}

export default function AgentSettingsPage() {
  return (
    <div className={styles.page}>
      <header className={styles.settingsHead}>
        <Link href="/dashboard/agent" className={styles.back}>
          <span aria-hidden>←</span> Agent vocal
        </Link>
        <h1 className={styles.title}>Réglages de l&apos;agent</h1>
        <p className={styles.muted}>
          À faire une fois, puis à retoucher de temps en temps : mise en service, numéros, essai.
        </p>
      </header>
      <Suspense fallback={<PageLoading />}>
        <Settings />
      </Suspense>
    </div>
  );
}
