// Macros de Spectrum 2 pour webpack, compatibles avec le cache persistant de Next.js.
//
// unplugin-parcel-macros garde le CSS produit par style() dans des modules virtuels en mémoire
// (« macro-<hash>.css »). Webpack, lui, met en cache sur disque les fichiers déjà transformés : au
// lancement suivant, ces fichiers importent un CSS virtuel que le nouveau processus ne connaît plus
// (« Module not found: Can't resolve 'macro-….css' »). On enveloppe donc le plugin : chaque CSS est
// écrit dans un vrai fichier, nommé d'après son contenu, et l'import pointe vers ce fichier.
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { createUnplugin } from "unplugin";
import macros from "unplugin-parcel-macros";

const ASSET_IMPORT = /^import "(macro-[0-9a-f]{64}\.[a-z]+)";$/gm;

/** Écrit le fichier de façon atomique (les compilations serveur et client tournent en parallèle). */
function writeOnce(file, content) {
  if (existsSync(file)) return;
  const temporary = `${file}.${randomUUID()}.tmp`;
  writeFileSync(temporary, content);
  try {
    renameSync(temporary, file);
  } catch (error) {
    rmSync(temporary, { force: true });
    if (!existsSync(file)) throw error;
  }
}

/**
 * @param {string} outputDir dossier où écrire le CSS généré (dans .next/cache, comme le cache webpack)
 */
export function spectrumMacros(outputDir) {
  mkdirSync(outputDir, { recursive: true });
  const raw = macros.raw({}, { framework: "webpack" });

  return createUnplugin(() => ({
    name: "spectrum-macros",
    enforce: "pre",
    transformInclude: (id) => raw.transformInclude(id),
    async transform(code, id) {
      const result = await raw.transform.call(this, code, id);
      if (!result) return;
      const rewritten = result.code.replace(ASSET_IMPORT, (_line, assetId) => {
        const file = path.join(outputDir, assetId);
        writeOnce(file, raw.load(assetId));
        return `import ${JSON.stringify(file.split(path.sep).join("/"))};`;
      });
      return { code: rewritten, map: result.map };
    },
    watchChange(id, change) {
      raw.watchChange?.call(this, id, change);
    },
  })).webpack();
}
