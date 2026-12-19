/**
 * Weekly mode, no bot in the group:
 *   npm run importa -- "WhatsApp Chat - Gruppo.zip"
 * Scores the new photos in the export, updates the leaderboard and writes the message to paste into the group.
 */
import "./errori.js";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { openExport, parsePhotoMessages } from "./chat-export.js";
import { config } from "./config.js";
import { getMeta, isKnown, setMeta, upsertPlayer } from "./db.js";
import type { Verdict } from "./judge.js";
import { bestDir, formatStandings, runFinal, standings } from "./leaderboard.js";
import { scorePhoto } from "./punteggio.js";

const file = process.argv[2];
if (!file || !fs.existsSync(file)) {
  console.error('Uso: npm run importa -- "percorso/della/chat-esportata.zip"');
  process.exit(1);
}

const exp = openExport(file);
const allPhotos = parsePhotoMessages(exp.chatText, (name) => exp.readFile(name) !== null);
const photos = allPhotos.filter((p) => p.day >= config.startDate);
if (allPhotos.length === 0) {
  console.error('Nella chat non ho trovato foto. Hai esportato con "Allega media" / "Includi file multimediali"?');
  process.exit(1);
}
if (photos.length === 0) {
  const first = allPhotos[0].day, last = allPhotos[allPhotos.length - 1].day;
  console.error(
    `Ho trovato ${allPhotos.length} foto, dal ${first} al ${last}, ma la gara parte dal ${config.startDate} (START_DATE nel file .env), quindi non ne conta nessuna.\n` +
      `Per una prova metti per esempio START_DATE=${first} nel file .env. Se queste date ti sembrano sbagliate, prova DATE_ORDER=mdy.`,
  );
  process.exit(1);
}

const scored: { name: string; day: string; v: Verdict }[] = [];
const healthNotes: string[] = [];
const counts: Record<string, number> = {};

console.log(`${photos.length} foto nella chat dal ${config.startDate}. Valuto quelle nuove...`);
for (const p of photos) {
  upsertPlayer(p.sender, p.sender); // in an export the player is identified by the name shown in the chat
  // Stable id for this message, so importing a longer export later doesn't score it twice.
  const msgId = "exp:" + crypto.createHash("sha1").update(`${p.sender}|${p.day}|${p.time}|${p.file}`).digest("hex");
  if (isKnown(msgId)) {
    counts.already_seen = (counts.already_seen ?? 0) + 1;
    continue;
  }
  const original = exp.readFile(p.file);
  if (!original) continue;
  const out = await scorePhoto({ msgId, playerId: p.sender, original, day: p.day, judgeOutOfCompetition: false });
  counts[out.kind] = (counts[out.kind] ?? 0) + 1;
  if (out.kind === "already_seen") continue;
  process.stdout.write(out.kind === "scored" ? "💩" : ".");
  if (out.kind === "scored") {
    scored.push({ name: p.sender, day: p.day, v: out.verdict });
    if (out.verdict.healthNote) healthNotes.push(`${p.sender} (${p.day}): ${out.verdict.healthNote}`);
  }
}
console.log("\n");

// ---------- Message for the group ----------

const lastDay = photos.reduce((max, p) => (p.day > max ? p.day : max), photos[0].day);
const month = lastDay.slice(0, 7);
const parts: string[] = [];

if (scored.length) {
  const top = [...scored].sort((a, b) => b.v.total - a.v.total).slice(0, 5);
  const fmtDay = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7);
  parts.push(
    `💩 *Le migliori dall'ultimo aggiornamento* (${scored.length} foto in gara)\n` +
      top.map((s) => `*${s.v.total.toFixed(1)}* ${s.name} (${fmtDay(s.day)}, Bristol ${s.v.bristol})\n_${s.v.comment}_`).join("\n"),
  );
  const cheats = scored.filter((s) => s.v.penalty);
  if (cheats.length) parts.push(`🚨 Tentata corruzione del giudice (-3): ${cheats.map((s) => s.name).join(", ")}`);
  const suspicious = scored.filter((s) => s.v.suspicious);
  if (suspicious.length) parts.push(`🤨 Dubbi sull'originalità della foto: ${suspicious.map((s) => s.name).join(", ")}`);
}

// Months that are over and still have their final pending.
const bestRoot = path.join(config.dataDir, "best");
const pending = fs.existsSync(bestRoot)
  ? fs.readdirSync(bestRoot).filter((m) => /^\d{4}-\d{2}$/.test(m) && m < month && !getMeta(`final:${m}`)).sort()
  : [];
for (const m of pending) {
  console.log(`Finale di ${m} in corso...`);
  parts.push(formatStandings(`Classifica finale ${m}`, standings(m)));
  if (fs.existsSync(bestDir(m))) parts.push(await runFinal(m));
  setMeta(`final:${m}`, "done");
}

parts.push(formatStandings(`Classifica ${month}`, standings(month)));
parts.push(formatStandings(`Classifica ${month.slice(0, 4)}`, standings(month.slice(0, 4))));

const message = parts.join("\n\n");
const outFile = path.join(config.dataDir, "da-incollare.txt");
fs.writeFileSync(outFile, message, "utf8");

console.log("────────── Da incollare nel gruppo ──────────\n");
console.log(message);
console.log("\n─────────────────────────────────────────────");
console.log(`(Anche in ${outFile})`);
const skipped = [
  counts.already_seen && `${counts.already_seen} già valutate`,
  counts.out_of_competition && `${counts.out_of_competition} fuori gara (non la prima del giorno)`,
  counts.duplicate && `${counts.duplicate} doppie`,
  counts.not_stool && `${counts.not_stool} non erano cacche`,
  counts.refused && `${counts.refused} rifiutate dal giudice`,
].filter(Boolean);
if (skipped.length) console.log(`Saltate: ${skipped.join(", ")}.`);

if (healthNotes.length) {
  console.log("\n🩺 Da girare IN PRIVATO, non nel gruppo (il giudice non è un medico e può sbagliare):");
  for (const n of healthNotes) console.log("  " + n);
}
