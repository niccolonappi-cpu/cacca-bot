import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";
import { bestOfMonth, playerName, postsInPeriod, type PostRow } from "./db.js";
import { compare } from "./judge.js";

export type Row = { id: string; name: string; n: number; avg: number; score: number; best: number; streak: number };

/** Bayesian average: with few posts the average is pulled toward the group mean, so one lucky photo isn't enough. */
export function standings(prefix: string): Row[] {
  const posts = postsInPeriod(prefix);
  if (posts.length === 0) return [];
  const groupMean = posts.reduce((s, p) => s + p.total, 0) / posts.length;
  const byPlayer = new Map<string, { totals: number[]; days: string[] }>();
  for (const p of posts) {
    const e = byPlayer.get(p.player_id) ?? { totals: [], days: [] };
    e.totals.push(p.total);
    e.days.push(p.day);
    byPlayer.set(p.player_id, e);
  }
  const C = config.bayesC;
  return [...byPlayer.entries()]
    .map(([id, { totals, days }]) => {
      const sum = totals.reduce((a, b) => a + b, 0);
      return {
        id,
        name: playerName(id),
        n: totals.length,
        avg: sum / totals.length,
        score: (C * groupMean + sum) / (C + totals.length),
        best: Math.max(...totals),
        streak: longestStreak(days),
      };
    })
    .sort((a, b) => b.score - a.score);
}

function longestStreak(days: string[]): number {
  const sorted = [...new Set(days)].sort();
  let best = 0, cur = 0, prev: number | null = null;
  for (const d of sorted) {
    const t = Date.parse(d + "T00:00:00Z") / 86_400_000;
    cur = prev !== null && t - prev === 1 ? cur + 1 : 1;
    best = Math.max(best, cur);
    prev = t;
  }
  return best;
}

export function previousMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

const MEDALS = ["🥇", "🥈", "🥉"];

export function formatStandings(title: string, all: Row[]): string {
  if (all.length === 0) return `*${title}*\nAncora nessuna cacca in gara.`;
  const rows = all.filter((r) => r.n >= config.minPosts);
  const waiting = all.filter((r) => r.n < config.minPosts);
  const lines = rows.map(
    (r, i) => `${MEDALS[i] ?? `${i + 1}.`} *${r.name}*: ${r.score.toFixed(2)} (media ${r.avg.toFixed(1)}, ${r.n} foto, record ${r.best.toFixed(1)}, serie ${r.streak} gg)`,
  );
  if (rows.length === 0) lines.push(`Nessuno ha ancora ${config.minPosts} foto.`);
  if (waiting.length) lines.push(`_In attesa (meno di ${config.minPosts} foto): ${waiting.map((r) => `${r.name} ${r.n}`).join(", ")}_`);
  return `*${title}*\n${lines.join("\n")}`;
}

const csvCell = (value: string | number): string => {
  const s = String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function formatPostsCsv(rows: PostRow[]): string {
  const header = "giorno,mese,giocatore,bristol,forma,dimensione,presentazione,penalita,totale";
  const body = rows.map((r) =>
    [r.day, r.month, r.name, r.bristol, r.forma, r.dimensione, r.presentazione, r.penalty, r.total].map(csvCell).join(","),
  );
  return [header, ...body].join("\n") + "\n";
}

// ---------- Monthly final ----------

export const bestDir = (month: string) => path.join(config.dataDir, "best", month);
export const playerFileName = (playerId: string) => encodeURIComponent(playerId).replace(/\*/g, "%2A") + ".jpg";

/** Round robin among each player's best photo of the month, judged in pairs. */
export async function runFinal(month: string): Promise<string> {
  const dir = bestDir(month);
  if (!fs.existsSync(dir)) return `Nessuna foto salvata per ${month}.`;
  const entries = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".jpg"))
    .map((f) => ({ id: decodeURIComponent(f.slice(0, -4)), img: fs.readFileSync(path.join(dir, f)) }));
  if (entries.length < 2) return `Servono almeno due finalisti per ${month}.`;

  const points = new Map(entries.map((e) => [e.id, 0]));
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const winsA = await compare(entries[i].img, entries[j].img);
      points.set(entries[i].id, points.get(entries[i].id)! + winsA);
      points.set(entries[j].id, points.get(entries[j].id)! + (2 - winsA));
    }
  }
  // Tie: the higher score of the best photo wins.
  const ranking = [...points.entries()].sort((a, b) => b[1] - a[1] || (bestOfMonth(b[0], month) ?? 0) - (bestOfMonth(a[0], month) ?? 0));
  const lines = ranking.map(([id, p], i) => `${MEDALS[i] ?? `${i + 1}.`} *${playerName(id)}*: ${p} ${p === 1 ? "punto" : "punti"}`);

  // The photos aren't needed anymore: delete them.
  fs.rmSync(dir, { recursive: true, force: true });
  return `🏆 *Finale di ${month}*: tutti contro tutti, migliore foto del mese di ognuno.\n${lines.join("\n")}\n\n👑 Cacca del mese: *${playerName(ranking[0][0])}*`;
}
