import { daysOfPlayer } from "./db.js";
import type { Verdict } from "./judge.js";

export type ScoredPhoto = { name: string; day: string; v: Verdict };

/** Everyone tied at the top for a value (higher is better unless lowest = true). */
function winners<T>(items: T[], value: (x: T) => number, name: (x: T) => string, lowest = false) {
  if (items.length === 0) return null;
  const vals = items.map(value);
  const target = lowest ? Math.min(...vals) : Math.max(...vals);
  const names = [...new Set(items.filter((_, i) => vals[i] === target).map(name))];
  return { names: names.join(" e "), value: target, tied: names.length };
}

function dayNumber(d: string) {
  return Date.parse(d + "T00:00:00Z") / 86_400_000;
}

/** Consecutive days with a photo in competition, still running on `today` (or yesterday, if today hasn't come yet). */
export function currentStreak(playerId: string, today: string): number {
  const days = new Set(daysOfPlayer(playerId).filter((d) => d <= today).map(dayNumber));
  let t = dayNumber(today);
  if (!days.has(t)) t -= 1;
  let n = 0;
  while (days.has(t)) {
    n++;
    t--;
  }
  return n;
}

/** Fun awards for the photos scored since the last update. Returns null when there are too few to be meaningful. */
export function weeklyAwards(scored: ScoredPhoto[], today: string): string | null {
  if (scored.length < 3 || new Set(scored.map((s) => s.name)).size < 3) return null; // with 2 people the awards make no sense
  const lines: string[] = [];
  const players = [...new Set(scored.map((s) => s.name))];

  const big = winners(scored, (s) => s.v.dimensione * 100 + s.v.total, (s) => s.name);
  if (big) lines.push(`🐘 *Il Colosso*: ${big.names} (dimensione ${Math.floor(big.value / 100)})`);

  const photo = winners(scored, (s) => s.v.presentazione, (s) => s.name);
  if (photo && photo.tied <= 2) lines.push(`📸 *Fotografo della settimana*: ${photo.names} (presentazione ${photo.value})`);

  const perfect = winners(players, (p) => scored.filter((s) => s.name === p && s.v.bristol === 4).length, (p) => p);
  if (perfect && perfect.value > 0 && perfect.tied <= 2)
    lines.push(`🎯 *Il Cecchino*: ${perfect.names} (${perfect.value} ${perfect.value === 1 ? "Bristol 4 perfetto" : "Bristol 4 perfetti"})`);

  const busy = winners(players, (p) => scored.filter((s) => s.name === p).length, (p) => p);
  if (busy && busy.value >= 2 && busy.tied === 1) lines.push(`📅 *Lo Stakanovista*: ${busy.names} (${busy.value} foto in gara)`);

  const streak = winners(players, (p) => currentStreak(p, today), (p) => p);
  if (streak && streak.value >= 3) lines.push(`🔥 *Serie in corso*: ${streak.names} (${streak.value} giorni di fila)`);

  if (scored.length >= 4 && players.length >= 2) {
    const worst = winners(scored, (s) => s.v.total, (s) => s.name, true);
    if (worst && worst.tied === 1) lines.push(`🥄 *Cucchiaio di legno*: ${worst.names} (${worst.value.toFixed(1)})`);
  }

  return lines.length ? `🏅 *Premi della settimana*\n${lines.join("\n")}` : null;
}
