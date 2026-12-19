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
import { spawn } from "node:child_process";
import { copyToClipboard } from "./appunti.js";
import { bestDir, formatStandings, runFinal, standings } from "./leaderboard.js";
import { standingsImage } from "./podio.js";
import { weeklyAwards } from "./premi.js";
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

// Stable id for each message, so importing a longer export later doesn't score it twice.
const withIds = photos.map((p) => ({
  p,
  msgId: "exp:" + crypto.createHash("sha1").update(`${p.sender}|${p.day}|${p.time}|${p.file}`).digest("hex"),
}));
for (const { p } of withIds) upsertPlayer(p.sender, p.sender); // in an export the player is identified by the name shown in the chat
const todo = withIds.filter(({ msgId }) => !isKnown(msgId));
counts.already_seen = withIds.length - todo.length;

const fmtLeft = (ms: number) => (ms < 60_000 ? "meno di un minuto" : `circa ${Math.round(ms / 60_000)} min`);
console.log(
  todo.length
    ? `${photos.length} foto nella chat dal ${config.startDate}, ${todo.length} da valutare. Puoi lasciarlo lavorare e fare altro.`
    : `${photos.length} foto nella chat dal ${config.startDate}: nessuna nuova da valutare.`,
);
const t0 = Date.now();
for (const [i, { p, msgId }] of todo.entries()) {
  const original = exp.readFile(p.file);
  if (original) {
    const out = await scorePhoto({ msgId, playerId: p.sender, original, day: p.day, judgeOutOfCompetition: false });
    counts[out.kind] = (counts[out.kind] ?? 0) + 1;
    if (out.kind === "scored") {
      scored.push({ name: p.sender, day: p.day, v: out.verdict });
      if (out.verdict.healthNote) healthNotes.push(`${p.sender} (${p.day}): ${out.verdict.healthNote}`);
    }
  }
  const done = i + 1;
  const left = ((Date.now() - t0) / done) * (todo.length - done);
  process.stdout.write(`\r💩 ${done}/${todo.length} foto valutate${done < todo.length ? ` · ${fmtLeft(left)} alla fine` : ""}          `);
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
  const awards = weeklyAwards(scored, lastDay);
  if (awards) parts.push(awards);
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
console.log(
  copyToClipboard(message, outFile)
    ? `✅ Messaggio già copiato: apri il gruppo e incollalo. (È anche in ${outFile})`
    : `(Anche in ${outFile})`,
);

const png = await standingsImage(month, standings(month));
if (png) {
  const imgFile = path.resolve(config.dataDir, "classifica.png");
  fs.writeFileSync(imgFile, png);
  console.log(`🖼️  Immagine della classifica da mandare nel gruppo: ${imgFile}`);
  // On Windows, open the folder with the image already selected.
  if (process.platform === "win32") spawn("explorer", [`/select,${imgFile}`], { detached: true, stdio: "ignore" }).unref();
}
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
