/**
 * Liste les anciennes photos validées que l'entraînement ne montre plus.
 * Sans option, rien n'est modifié. Avec --apply, elles sont retirées.
 */
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { cleanLegacyValidated } = require("../server/services/quizPoolService.js");

const apply = process.argv.includes("--apply");
const rows = await cleanLegacyValidated({ apply });
for (const row of rows) console.log(`${row.name} [${row.kinds.join(", ")}] ${row.title}`);
console.log(`${rows.length} photo(s) ${apply ? "retirée(s)" : "à retirer (relancer avec --apply)"}.`);
