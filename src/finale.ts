/** Monthly final by hand (normally `npm run importa` does it on its own):  npm run finale -- 2027-01 */
import "./errori.js";
import fs from "node:fs";
import { setMeta } from "./db.js";
import { bestDir, runFinal } from "./leaderboard.js";

const month = process.argv[2];
if (!/^\d{4}-\d{2}$/.test(month ?? "")) {
  console.error("Uso: npm run finale -- AAAA-MM");
  process.exit(1);
}
const dir = bestDir(month);
const finalists = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".jpg")).length : 0;
if (finalists < 2) {
  console.error(finalists === 0 ? `Nessuna foto salvata per ${month}.` : `Servono almeno due finalisti per ${month}.`);
  process.exit(1);
}
console.log(await runFinal(month));
setMeta(`final:${month}`, "done");
