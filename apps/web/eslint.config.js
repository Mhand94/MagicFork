import { nextJsConfig } from "@repo/eslint-config/next-js";

/** @type {import("eslint").Linter.Config[]} */
export default [
  ...nextJsConfig,
  {
    ignores: ["drizzle/**", "src/components/ui/**"],
  },
  {
    // Scripts en ligne de commande : l'affichage dans le terminal est leur rôle.
    files: ["scripts/**/*.ts"],
    rules: { "no-console": "off" },
  },
];
