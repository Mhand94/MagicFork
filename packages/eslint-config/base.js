import babelParser from "@babel/eslint-parser";
import js from "@eslint/js";
import eslintConfigPrettier from "eslint-config-prettier";
import turboPlugin from "eslint-plugin-turbo";
import onlyWarn from "eslint-plugin-only-warn";

/**
 * Configuration ESLint partagée du monorepo.
 *
 * Le parseur Babel (preset TypeScript) est utilisé à la place de typescript-eslint,
 * qui ne prend pas encore en charge TypeScript 7. La vérification des types reste
 * assurée par `tsc` (script `typecheck`).
 *
 * @type {import("eslint").Linter.Config[]}
 * */
export const config = [
  js.configs.recommended,
  eslintConfigPrettier,
  {
    languageOptions: {
      parser: babelParser,
      parserOptions: {
        requireConfigFile: false,
        babelOptions: {
          presets: ["@babel/preset-typescript", ["@babel/preset-react", { runtime: "automatic" }]],
        },
      },
    },
    plugins: {
      turbo: turboPlugin,
    },
    rules: {
      "turbo/no-undeclared-env-vars": "warn",
      eqeqeq: ["error", "always"],
      "no-console": ["warn", { allow: ["warn", "error"] }],
    },
  },
  {
    // TypeScript vérifie déjà les identifiants (types globaux, namespaces…).
    files: ["**/*.ts", "**/*.tsx", "**/*.mts"],
    rules: {
      "no-undef": "off",
      // Les imports utilisés uniquement comme types sont invisibles pour cette règle :
      // TypeScript s'en charge (noUnusedLocals / noUnusedParameters).
      "no-unused-vars": "off",
    },
  },
  {
    plugins: {
      onlyWarn,
    },
  },
  {
    ignores: ["dist/**", ".turbo/**"],
  },
];
