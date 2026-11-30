import "server-only";

import { env } from "@/lib/env";
import { isAgentConfigured } from "@/lib/voice-agent/agent";
import { isTelephonyConfigured } from "@/lib/voice-agent/twilio";

/** Où en est la mise en service de l'agent : une ligne par étape, dans l'ordre où on les fait. */
export function agentSetup(staffPhone: string | null | undefined) {
  const steps = {
    apiKey: isAgentConfigured(),
    twilio: Boolean(env.TWILIO_AUTH_TOKEN),
    publicUrl: Boolean(env.PUBLIC_APP_URL),
    webhooks: isTelephonyConfigured(),
    staffPhone: Boolean(staffPhone),
  };
  const values = Object.values(steps);
  return {
    steps,
    total: values.length,
    done: values.filter(Boolean).length,
    /** L'agent décroche : sa clé et la téléphonie sont en place. */
    ready: steps.apiKey && steps.webhooks,
  };
}
