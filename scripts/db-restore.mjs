/**
 * Remet une sauvegarde (créée par pnpm db:backup) dans la base de données locale.
 *
 * Usage : pnpm db:restore backups/magicfork-2026-11-30-1800.dump --confirmer
 *         options : --base <nom>   remet la sauvegarde dans une autre base du même serveur
 *                                  (elle doit exister), sans toucher à la base habituelle
 *
 * ATTENTION : le contenu actuel de la base visée est REMPLACÉ par celui de la sauvegarde. C'est
 * pour cela que `--confirmer` est obligatoire. En cas de doute, lancez d'abord pnpm db:backup.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const INSIDE = "/tmp/magicfork-restore.dump";

const args = process.argv.slice(2).filter((arg) => arg !== "--");
const confirmed = args.includes("--confirmer");
const baseIndex = args.indexOf("--base");
const base = baseIndex >= 0 ? args[baseIndex + 1] : null;
const file = args.find((arg, index) => !arg.startsWith("--") && index !== baseIndex + 1);

if (!file || (baseIndex >= 0 && !base)) {
  console.error("Usage : pnpm db:restore <fichier.dump> --confirmer [--base <nom>]");
  process.exit(1);
}
if (base && !/^[a-z_][a-z0-9_]*$/.test(base)) {
  console.error("❌ Nom de base invalide (lettres minuscules, chiffres et _ uniquement).");
  process.exit(1);
}
// pnpm lance le script depuis la racine du dépôt : le chemin donné se lit depuis là.
const source = resolve(root, file);
if (!existsSync(source)) {
  console.error(`❌ Fichier introuvable : ${file}`);
  process.exit(1);
}
if (!confirmed) {
  console.error(`⚠️  Le contenu actuel de la base ${base ?? "locale"} sera remplacé par ${file}.`);
  console.error("   Relancez la commande avec --confirmer pour le faire.");
  process.exit(1);
}

function docker(dockerArgs, label) {
  const result = spawnSync("docker", ["compose", ...dockerArgs], {
    cwd: root,
    stdio: ["ignore", "inherit", "inherit"],
  });
  if (result.status !== 0) {
    console.error(`❌ ${label} a échoué. La base est-elle démarrée (pnpm db:up) ?`);
    process.exit(1);
  }
}

const target = base ? `"${base}"` : '"$POSTGRES_DB"';
docker(["cp", source, `postgres:${INSIDE}`], "La copie du fichier");
// Tout ou rien : si la sauvegarde ne se remet pas entièrement, la base reste comme elle était.
docker(
  [
    "exec",
    "-T",
    "postgres",
    "sh",
    "-c",
    `pg_restore -U "$POSTGRES_USER" -d ${target} --clean --if-exists --no-owner --single-transaction ${INSIDE}`,
  ],
  "La remise en place",
);
docker(["exec", "-T", "postgres", "rm", "-f", INSIDE], "Le nettoyage");
console.log(`✅ Sauvegarde remise en place dans la base ${base ?? "locale"} : ${file}`);
