import "server-only";

import Anthropic from "@anthropic-ai/sdk";

import type { TranscriptLine } from "@/db/schema";
import { env } from "@/lib/env";
import type { AgentRestaurant } from "@/lib/reservations";

import { callContext, restaurantPrompt } from "./prompt";
import { type AgentEvent, agentTools, executeTool } from "./tools";

/**
 * Un tour de parole de l'agent : la personne vient de dire quelque chose, l'agent répond, en se
 * servant de ses outils si besoin (vérifier une disponibilité, réserver, annuler…).
 *
 * D'après le projet open source AIVA (https://github.com/7XLabs/Aiva, licence MIT), adapté aux
 * réservations de restaurant et à la base de l'application.
 */

/** Modèle par défaut ; la variable AGENT_MODEL permet d'en choisir un autre (plus rapide, moins cher). */
const DEFAULT_MODEL = "claude-opus-5-5";

/**
 * Le modèle bascule seul sur un modèle de repli si une demande est écartée par ses filtres de
 * sécurité : l'appel continue au lieu de rester sans réponse.
 */
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

/** Un appel en cours ne peut pas attendre : outils en boucle bornée, historique limité. */
const MAX_TOOL_ROUNDS = 5;
const MAX_HISTORY_LINES = 30;
/** Twilio abandonne un webhook au bout de 15 secondes : le tour doit être rendu avant. */
const TURN_BUDGET_MS = 13_000;

const FALLBACK_REPLY = "Excusez-moi, je n'ai pas bien saisi. Pouvez-vous répéter ?";
const BUSY_REPLY =
  "Je suis désolé, j'ai un souci technique en ce moment. Pouvez-vous rappeler dans quelques minutes ? Merci, au revoir.";
const NOT_CONFIGURED_REPLY =
  "L'assistant vocal n'est pas encore configuré : il manque la clé de l'API Anthropic sur le serveur.";

export type AgentTurn = {
  reply: string;
  events: AgentEvent[];
  /** Vrai si l'agent n'a pas pu répondre (clé absente, API indisponible). */
  failed?: "not_configured" | "unavailable";
};

/** Fonction qui interroge le modèle. Injectable : les tests la remplacent par un modèle scénarisé. */
export type CreateMessage = (
  params: Anthropic.Beta.MessageCreateParamsNonStreaming,
  options: { timeout: number },
) => Promise<Anthropic.Beta.BetaMessage>;

let client: Anthropic | null = null;

function defaultCreateMessage(): CreateMessage | null {
  if (!env.ANTHROPIC_API_KEY) return null;
  // Aucune nouvelle tentative automatique : le budget de temps d'un tour ne le permet pas.
  client ??= new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 0 });
  const anthropic = client;
  return (params, options) => anthropic.beta.messages.create(params, options);
}

export const isAgentConfigured = () => Boolean(env.ANTHROPIC_API_KEY);

/** L'historique de l'appel, au format de l'API : il doit commencer par une réplique de l'appelant. */
function toMessages(transcript: TranscriptLine[], callerSaid: string): Anthropic.Beta.BetaMessageParam[] {
  let lines = transcript.slice(-MAX_HISTORY_LINES);
  while (lines.length > 0 && lines[0]?.role !== "caller") lines = lines.slice(1);
  return [
    ...lines.map((line) => ({
      role: line.role === "caller" ? ("user" as const) : ("assistant" as const),
      content: line.text,
    })),
    { role: "user" as const, content: callerSaid },
  ];
}

export async function runAgentTurn(input: {
  restaurant: AgentRestaurant;
  /** Répliques déjà échangées ; la première est la phrase d'accueil de l'agent. */
  transcript: TranscriptLine[];
  callerSaid: string;
  callId: string | null;
  callerPhone: string | null;
  channel: "phone" | "simulator";
  now?: Date;
  createMessage?: CreateMessage;
}): Promise<AgentTurn> {
  const createMessage = input.createMessage ?? defaultCreateMessage();
  if (!createMessage) return { reply: NOT_CONFIGURED_REPLY, events: [], failed: "not_configured" };

  const now = input.now ?? new Date();
  const deadline = Date.now() + TURN_BUDGET_MS;
  const events: AgentEvent[] = [];
  const messages = toMessages(input.transcript, input.callerSaid);
  const greeting = input.transcript.find((line) => line.role === "agent")?.text ?? "";

  for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
    const remaining = deadline - Date.now();
    if (remaining < 1_500) break;

    let response: Anthropic.Beta.BetaMessage;
    try {
      response = await createMessage(
        {
          model: env.AGENT_MODEL ?? DEFAULT_MODEL,
          // Réponses volontairement courtes (elles sont dites à voix haute) : inutile de viser plus.
          max_tokens: 4096,
          // Peu de réflexion par tour : au téléphone, c'est le délai de réponse qui compte.
          output_config: { effort: "low" },
          betas: [FALLBACK_BETA],
          fallbacks: "default",
          system: [
            // Stable d'un tour à l'autre : mis en cache. Ce qui change vient après.
            { type: "text", text: restaurantPrompt(input.restaurant), cache_control: { type: "ephemeral" } },
            {
              type: "text",
              text: callContext({ now, callerPhone: input.callerPhone, greeting, channel: input.channel }),
            },
          ],
          tools: agentTools,
          messages,
        },
        { timeout: remaining },
      );
    } catch (error) {
      if (
        error instanceof Anthropic.AuthenticationError ||
        error instanceof Anthropic.PermissionDeniedError
      ) {
        console.error("[agent vocal] Clé de l'API Anthropic refusée :", error.message);
        return { reply: NOT_CONFIGURED_REPLY, events, failed: "not_configured" };
      }
      if (error instanceof Anthropic.BadRequestError) {
        // Requête mal formée : c'est un défaut du code, pas une panne passagère.
        console.error("[agent vocal] Requête refusée par l'API :", error.message);
        return { reply: BUSY_REPLY, events: [...events, "end_call"], failed: "unavailable" };
      }
      if (error instanceof Anthropic.APIError) {
        // Limite de débit, surcharge, délai dépassé, réseau : rien à tenter de plus pendant l'appel.
        console.error("[agent vocal] API indisponible :", error.message);
        return { reply: BUSY_REPLY, events: [...events, "end_call"], failed: "unavailable" };
      }
      throw error;
    }

    if (response.stop_reason === "refusal") {
      return {
        reply: "Je ne peux pas vous aider sur ce point. Souhaitez-vous réserver une table ?",
        events,
      };
    }

    const toolUses = response.content.filter(
      (block): block is Anthropic.Beta.BetaToolUseBlock => block.type === "tool_use",
    );
    if (response.stop_reason !== "tool_use" || toolUses.length === 0) {
      const reply = response.content
        .filter((block): block is Anthropic.Beta.BetaTextBlock => block.type === "text")
        .map((block) => block.text)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      return { reply: reply || FALLBACK_REPLY, events };
    }

    // Le tour de l'assistant est renvoyé tel quel (blocs de réflexion compris), puis tous les
    // résultats d'outils dans un seul message.
    messages.push({ role: "assistant", content: response.content });
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const toolUse of toolUses) {
      const outcome = await executeTool(input.restaurant, toolUse.name, toolUse.input, {
        callId: input.callId,
        callerPhone: input.callerPhone,
        now,
      });
      if (outcome.event) events.push(outcome.event);
      results.push({
        type: "tool_result",
        tool_use_id: toolUse.id,
        content: outcome.result,
        ...(outcome.isError ? { is_error: true } : {}),
      });
    }
    messages.push({ role: "user", content: results });
  }

  // Trop d'allers-retours ou plus de temps. Si une réservation a été écrite entre-temps, on le dit :
  // la personne ne doit pas raccrocher sans savoir que sa table est prise (ou annulée).
  if (events.includes("reservation_created")) {
    return {
      reply: "C'est noté, votre réservation est bien enregistrée. Puis-je faire autre chose pour vous ?",
      events,
    };
  }
  if (events.includes("reservation_cancelled")) {
    return {
      reply: "C'est fait, votre réservation est annulée. Puis-je faire autre chose pour vous ?",
      events,
    };
  }
  return { reply: FALLBACK_REPLY, events };
}
