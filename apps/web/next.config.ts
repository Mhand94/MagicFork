import { fileURLToPath } from "node:url";

import type { NextConfig } from "next";

import { spectrumMacros } from "./spectrum-macros.mjs";

// Macros de Spectrum 2 (style() est évalué à la compilation et produit du CSS statique).
// Une seule instance partagée par les compilations serveur et client.
const spectrumMacrosPlugin = spectrumMacros(
  fileURLToPath(new URL("./.next/cache/spectrum-macros", import.meta.url)),
);
// Spectrum 2 charge la police Adobe Clean depuis Typekit (serveurs Adobe) : licence réservée aux
// produits Adobe, et requête tierce contraire à notre politique RGPD. On remplace ce module par un
// module vide ; la police est fournie localement par next/font (Source Sans 3, licence OFL).
const spectrumFontsStub = fileURLToPath(new URL("./src/lib/spectrum-no-fonts.ts", import.meta.url));

const isDev = process.env.NODE_ENV === "development";
// HSTS et upgrade-insecure-requests seulement quand le site est réellement servi en https
// (jamais sur localhost : HSTS s'appliquerait à tous vos projets locaux).
const isHttps = process.env.BETTER_AUTH_URL?.startsWith("https://") ?? false;
// Aperçus vidéo locaux du service vision (http://127.0.0.1:<port>), autorisés seulement s'ils sont configurés.
const visionPreviewOrigins = [
  ...new Set(
    (process.env.VISION_PREVIEW_URLS ?? "")
      .split(",")
      .map((url) => url.trim())
      .filter(Boolean)
      .map((url) => new URL(url).origin),
  ),
].join(" ");

/**
 * Content Security Policy sans nonce (voir node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md).
 * Les nonces imposeraient un rendu dynamique de toutes les pages, incompatible avec le prérendu
 * de Cache Components. 'unsafe-eval' et les WebSockets ne sont autorisés qu'en développement (HMR).
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' blob: data:${visionPreviewOrigins ? ` ${visionPreviewOrigins}` : ""}`,
  "font-src 'self'",
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isHttps ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
  },
  ...(isHttps
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]
    : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  cacheComponents: true,
  // Désactivé : en développement (Next 16.4), combiné à Cache Components, il provoquait une boucle
  // de rechargement de la page toutes les secondes sur les routes dynamiques (/dashboard/salle).
  partialPrefetching: false,
  experimental: {
    // Le serveur MCP de développement écrit .next/dev/logs/next-development.log à chaque requête,
    // ce qui provoquait des rechargements en boucle du navigateur. Désactivé (n'affecte pas la production).
    mcpServer: false,
  },
  // Spectrum 2 exige webpack (next dev --webpack / next build --webpack) : ses macros ne
  // fonctionnent pas avec Turbopack.
  webpack(config, { webpack }) {
    config.plugins.push(
      spectrumMacrosPlugin,
      new webpack.NormalModuleReplacementPlugin(
        /[\\/]@react-spectrum[\\/]s2[\\/]dist[\\/]private[\\/]Fonts\.(mjs|cjs)$/,
        spectrumFontsStub,
      ),
    );
    return config;
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
