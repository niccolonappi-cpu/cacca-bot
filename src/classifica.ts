/**
 * Prints the current (or requested) standings without importing a chat export:
 *   npm run classifica
 *   npm run classifica -- 2027-01
 *   npm run classifica -- 2027
 */
import "./errori.js";
import { config } from "./config.js";
import { formatStandings, standings } from "./leaderboard.js";

const arg = process.argv[2];
if (arg) {
  if (!/^\d{4}(?:-\d{2})?$/.test(arg)) {
    console.error("Uso: npm run classifica -- [AAAA | AAAA-MM]");
    process.exit(1);
  }
  console.log(formatStandings(`Classifica ${arg}`, standings(arg)));
} else {
  const dayFmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: config.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const month = dayFmt.format(new Date()).slice(0, 7);
  const year = month.slice(0, 4);
  console.log(`${formatStandings(`Classifica ${month}`, standings(month))}\n\n${formatStandings(`Classifica ${year}`, standings(year))}`);
}
