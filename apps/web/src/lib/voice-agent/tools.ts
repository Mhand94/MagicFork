import "server-only";

import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

import { spokenDate, spokenTime, utcToZoned } from "@/lib/reservation-rules";
import {
  type AgentRestaurant,
  cancelReservation,
  createReservation,
  findAvailability,
  findUpcomingReservations,
  type Reservation,
} from "@/lib/reservations";

/**
 * Outils de l'agent téléphonique.
 *
 * Le modèle n'est jamais cru sur parole : chaque outil revalide ses entrées, et la création d'une
 * réservation revérifie la disponibilité au moment d'écrire. Quand un outil refuse, sa réponse dit
 * à l'agent quoi faire ensuite, pour qu'il se corrige dans le même tour de parole.
 */

/** Ce qu'un outil a provoqué, pour la suite de l'appel. */
export type AgentEvent = "reservation_created" | "reservation_cancelled" | "transfer" | "end_call";

export type ToolOutcome = { result: string; isError?: boolean; event?: AgentEvent };

export type ToolContext = { callId: string | null; callerPhone: string | null; now: Date };

const DATE = { type: "string", description: "Date au format AAAA-MM-JJ, par exemple 2026-12-05." } as const;
const TIME = {
  type: "string",
  description: "Heure locale au format HH:MM sur 24 heures, par exemple 20:30.",
} as const;
const PARTY = { type: "integer", description: "Nombre de personnes." } as const;

// `strict: true` garantit des arguments conformes au schéma (tous les champs présents, aucun en trop).
export const agentTools: Anthropic.Beta.BetaTool[] = [
  {
    name: "check_availability",
    description:
      "Vérifie s'il reste une table pour un jour, une heure et un nombre de personnes. À appeler avant de proposer un créneau. Si c'est complet, renvoie les horaires voisins encore libres.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { date: DATE, time: TIME, party_size: PARTY },
      required: ["date", "time", "party_size"],
      additionalProperties: false,
    },
  },
  {
    name: "create_reservation",
    description:
      "Enregistre la réservation et attribue une table. À appeler seulement après que la personne a confirmé le jour, l'heure, le nombre de personnes et le nom.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        date: DATE,
        time: TIME,
        party_size: PARTY,
        guest_name: { type: "string", description: "Nom au nom duquel la table est réservée." },
        phone: {
          type: ["string", "null"],
          description: "Numéro où joindre la personne. null pour utiliser le numéro de l'appelant.",
        },
        notes: {
          type: ["string", "null"],
          description:
            "Demande particulière à transmettre à l'équipe (allergie, anniversaire, chaise haute…), sinon null.",
        },
      },
      required: ["date", "time", "party_size", "guest_name", "phone", "notes"],
      additionalProperties: false,
    },
  },
  {
    name: "find_reservations",
    description:
      "Retrouve les réservations à venir d'une personne, par son numéro de téléphone ou par son nom. À appeler avant toute annulation ou modification.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        phone: {
          type: ["string", "null"],
          description: "Numéro donné par la personne. null pour chercher avec le numéro de l'appelant.",
        },
        guest_name: {
          type: ["string", "null"],
          description: "Nom de la réservation, s'il est connu, sinon null.",
        },
      },
      required: ["phone", "guest_name"],
      additionalProperties: false,
    },
  },
  {
    name: "cancel_reservation",
    description:
      "Annule une réservation retrouvée avec find_reservations. À appeler seulement après que la personne a confirmé laquelle annuler.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        reservation_id: { type: "string", description: "Identifiant renvoyé par find_reservations." },
      },
      required: ["reservation_id"],
      additionalProperties: false,
    },
  },
  {
    name: "transfer_to_staff",
    description:
      "Passe l'appel à l'équipe du restaurant : demande hors de ton champ, tablée trop grande, réclamation, ou personne qui veut parler à quelqu'un.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { reason: { type: "string", description: "Motif en quelques mots, pour l'équipe." } },
      required: ["reason"],
      additionalProperties: false,
    },
  },
  {
    name: "end_call",
    description:
      "Raccroche. À appeler dans le même tour que ta phrase d'au revoir, quand la personne n'a plus besoin de rien.",
    strict: true,
    input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
  },
];

/* ------------------------------------------------------------------ exécution */

const slot = z.object({
  date: z.string(),
  time: z.string(),
  party_size: z.number().int(),
});
const createInput = slot.extend({
  guest_name: z.string(),
  phone: z.string().nullable(),
  notes: z.string().nullable(),
});
const findInput = z.object({ phone: z.string().nullable(), guest_name: z.string().nullable() });
const cancelInput = z.object({ reservation_id: z.uuid() });

const INVALID: ToolOutcome = {
  result:
    "Arguments invalides. Vérifie le format (date AAAA-MM-JJ, heure HH:MM, nombre entier) et recommence.",
  isError: true,
};

/** Une réservation décrite pour l'agent : de quoi la redire à voix haute, et son identifiant. */
function describe(reservation: Reservation) {
  const local = utcToZoned(new Date(reservation.startsAt));
  return `${spokenDate(local.date)} à ${spokenTime(local.time)}, ${reservation.partySize} personne${
    reservation.partySize > 1 ? "s" : ""
  }, au nom de ${reservation.guestName} (identifiant ${reservation.id})`;
}

const times = (values: string[]) => values.map(spokenTime).join(", ");

export async function executeTool(
  restaurant: AgentRestaurant,
  name: string,
  input: unknown,
  context: ToolContext,
): Promise<ToolOutcome> {
  switch (name) {
    case "check_availability": {
      const parsed = slot.safeParse(input);
      if (!parsed.success) return INVALID;
      const { date, time, party_size: partySize } = parsed.data;
      const availability = await findAvailability(restaurant, { date, time, partySize }, context.now);
      if (availability.available) {
        return {
          result: `Disponible : une table est libre le ${spokenDate(date)} à ${spokenTime(time)} pour ${partySize} personne${partySize > 1 ? "s" : ""}. Rien n'est encore réservé.`,
        };
      }
      return {
        result:
          availability.alternatives.length > 0
            ? `${availability.message} Horaires libres ce jour-là : ${times(availability.alternatives)}.`
            : availability.message,
      };
    }

    case "create_reservation": {
      const parsed = createInput.safeParse(input);
      if (!parsed.success) return INVALID;
      const { date, time, party_size: partySize, guest_name: guestName, phone, notes } = parsed.data;
      const created = await createReservation(
        restaurant,
        { date, time, partySize, guestName, phone: phone ?? context.callerPhone, notes },
        { source: "phone_agent", callId: context.callId },
        context.now,
      );
      if (!created.ok) {
        return {
          result:
            created.alternatives.length > 0
              ? `Réservation impossible. ${created.message} Horaires libres ce jour-là : ${times(created.alternatives)}.`
              : `Réservation impossible. ${created.message}`,
          isError: true,
        };
      }
      return {
        result: `Réservation enregistrée : ${describe(created.reservation)}. Confirme-la à la personne en une phrase.`,
        event: "reservation_created",
      };
    }

    case "find_reservations": {
      const parsed = findInput.safeParse(input);
      if (!parsed.success) return INVALID;
      const found = await findUpcomingReservations(
        restaurant.id,
        { phone: parsed.data.phone ?? context.callerPhone, guestName: parsed.data.guest_name },
        context.now,
      );
      if (found.length === 0) {
        return {
          result:
            "Aucune réservation à venir trouvée avec ce numéro ou ce nom. Demande l'autre information (le nom, ou le numéro donné lors de la réservation).",
        };
      }
      return { result: `Réservations à venir : ${found.slice(0, 5).map(describe).join(" ; ")}.` };
    }

    case "cancel_reservation": {
      const parsed = cancelInput.safeParse(input);
      if (!parsed.success) {
        return {
          result:
            "Identifiant de réservation invalide. Retrouve d'abord la réservation avec find_reservations.",
          isError: true,
        };
      }
      const cancelled = await cancelReservation(restaurant.id, parsed.data.reservation_id);
      if (!cancelled) {
        return {
          result: "Cette réservation est introuvable ou déjà annulée. Vérifie avec find_reservations.",
          isError: true,
        };
      }
      return {
        result: `Réservation annulée : ${describe(cancelled)}. Confirme l'annulation à la personne.`,
        event: "reservation_cancelled",
      };
    }

    case "transfer_to_staff":
      return {
        result: restaurant.settings.staffPhone
          ? "Transfert accepté. Dis en une phrase que tu passes l'appel à l'équipe."
          : "Aucun numéro de transfert n'est configuré. Dis que l'équipe n'est pas joignable par ton intermédiaire pour l'instant et propose à la personne de rappeler pendant le service.",
        ...(restaurant.settings.staffPhone ? { event: "transfer" as const } : {}),
      };

    case "end_call":
      return { result: "L'appel se terminera après ta phrase d'au revoir.", event: "end_call" };

    default:
      return { result: `Outil inconnu : ${name}.`, isError: true };
  }
}
