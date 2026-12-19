/** Monthly final by hand (normally `npm run importa` does it on its own):  npm run finale -- 2027-01 */
import "./errori.js";
import { setMeta } from "./db.js";
import { runFinal } from "./leaderboard.js";

const month = process.argv[2];
if (!/^\d{4}-\d{2}$/.test(month ?? "")) {
  console.error("Uso: npm run finale -- AAAA-MM");
  process.exit(1);
}
console.log(await runFinal(month));
setMeta(`final:${month}`, "done");
