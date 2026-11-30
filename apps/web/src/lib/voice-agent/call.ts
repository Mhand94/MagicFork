import "server-only";

import { randomUUID } from "node:crypto";

import type { CallOutcomeValue } from "@/db/schema";
import { type AgentRestaurant, type Call, getCall, recordTurn, startCall } from "@/lib/reservations";

import { type AgentTurn, type CreateMessage, runAgentTurn } from "./agent";
import { greetingFor } from "./prompt";
import type { AgentEvent } from "./tools";

/**
 * Déroulé d'un appel, commun au téléphone (webhooks Twilio) et au simulateur du tableau de bord :
 * décrocher, puis traiter chaque réplique de l'appelant.
 */

export type Channel = "phone" | "simulator";

/** Décroche : enregistre l'appel et renvoie la phrase d'accueil. */
export async function openCall(input: {
  restaurant: AgentRestaurant;
  channel: Channel;
  /** CallSid de Twilio ; un identifiant est généré pour le simulateur. */
  callId?: string;
  callerPhone: string | null;
}): Promise<Call> {
  return startCall({
    id: input.callId ?? `sim_${randomUUID()}`,
    restaurantId: input.restaurant.id,
    channel: input.channel,
    callerPhone: input.callerPhone,
    greeting: greetingFor(input.restaurant),
  });
}

const OUTCOMES: [AgentEvent, CallOutcomeValue][] = [
  ["reservation_created", "reservation_created"],
  ["reservation_cancelled", "reservation_cancelled"],
  ["transfer", "transferred"],
];

export type CallTurn = AgentTurn & { ended: boolean; transfer: boolean };

/** Traite ce que l'appelant vient de dire et enregistre l'échange dans le journal de l'appel. */
export async function answerCaller(input: {
  restaurant: AgentRestaurant;
  call: Call;
  callerSaid: string;
  createMessage?: CreateMessage;
  now?: Date;
}): Promise<CallTurn> {
  const { restaurant, call } = input;
  const turn = await runAgentTurn({
    restaurant,
    transcript: call.transcript,
    callerSaid: input.callerSaid,
    callId: call.id,
    callerPhone: call.callerPhone,
    channel: call.channel,
    ...(input.now ? { now: input.now } : {}),
    ...(input.createMessage ? { createMessage: input.createMessage } : {}),
  });

  const transfer = turn.events.includes("transfer");
  const ended = transfer || turn.events.includes("end_call");
  const outcome = OUTCOMES.find(([event]) => turn.events.includes(event))?.[1] ?? null;
  await recordTurn(restaurant.id, call.id, { caller: input.callerSaid, agent: turn.reply, outcome, ended });

  return { ...turn, ended, transfer };
}

export { getCall };
