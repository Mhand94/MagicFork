/**
 * Sauvegarde la base de données locale dans un fichier du dossier `backups/`.
 *
 * Usage : pnpm db:backup              crée backups/magicfork-AAAA-MM-JJ-HHMM.dump
 *
 * Le fichier contient TOUT : le plan de salle, les réservations, mais aussi les comptes (adresses,
 * mots de passe chiffrés). Il ne va donc jamais dans git (le dossier `backups/` est ignoré) : on le
 * garde sur une clé, un disque ou un espace privé. Pour le remettre : pnpm db:restore <fichier>.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const INSIDE = "/tmp/magicfork-backup.dump";

function docker(args, label) {
  const result = spawnSync("docker", ["compose", ...args], {
    cwd: root,
    stdio: ["ignore", "inherit", "inherit"],
  });
  if (result.status !== 0) {
    console.error(`❌ ${label} a échoué. La base est-elle démarrée (pnpm db:up) ?`);
    process.exit(1);
  }
}

const now = new Date();
const pad = (value) => String(value).padStart(2, "0");
const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
const file = join("backups", `magicfork-${stamp}.dump`);

mkdirSync(join(root, "backups"), { recursive: true });
// La sauvegarde se fait dans le conteneur (avec ses propres identifiants), puis le fichier en est sorti.
docker(
  ["exec", "-T", "postgres", "sh", "-c", `pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f ${INSIDE}`],
  "La sauvegarde",
);
docker(["cp", `postgres:${INSIDE}`, file], "La copie du fichier");
docker(["exec", "-T", "postgres", "rm", "-f", INSIDE], "Le nettoyage");

const size = Math.max(1, Math.round(statSync(join(root, file)).size / 1024));
console.log(`✅ Base sauvegardée : ${file} (${size} Ko)`);
console.log(
  "   Ce fichier contient les comptes : ne le mettez pas dans git, gardez-le dans un endroit privé.",
);
