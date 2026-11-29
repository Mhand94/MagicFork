import { toNextJsHandler } from "better-auth/next-js";

import { auth } from "@/lib/auth";

// Point d'entrée HTTP de Better Auth (/api/auth/*), protégé par son propre rate limiting
// et par la vérification d'origine (CSRF).
export const { GET, POST } = toNextJsHandler(auth);
