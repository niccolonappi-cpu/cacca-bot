import fs from "node:fs";
import path from "node:path";
import makeWASocket, {
  Browsers,
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  normalizeMessageContent,
  useMultiFileAuthState,
  type WAMessage,
  type WASocket,
} from "baileys";
import pino from "pino";
import qrcode from "qrcode-terminal";
import { config } from "./config.js";
import { allHashes, bestOfMonth, db, getMeta, hasPostOnDay, insertPost, playerName, setMeta, upsertPlayer } from "./db.js";
import { dHash, hamming, prepareForJudge } from "./image.js";
import { aggregate, judge, type Verdict } from "./judge.js";
import { bestDir, formatStandings, runFinal, standings } from "./leaderboard.js";

const logger = pino({ level: process.env.LOG_LEVEL ?? "warn" });
let sock: WASocket | null = null;
let connected = false;

// ---------- Dates in the group's timezone ----------

const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: config.timezone, year: "numeric", month: "2-digit", day: "2-digit" });
const dayOf = (d: Date) => dayFmt.format(d); // YYYY-MM-DD
const monthOf = (d: Date) => dayOf(d).slice(0, 7);
function previousMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

// ---------- Messages ----------

const RULES = `📜 *Regole*
• Si vota una foto al giorno a testa: la prima del giorno. Le altre ricevono un voto "fuori gara".
• Voto su 10: forma (scala di Bristol, il tipo 4 è l'ideale) 50%, dimensione 25%, presentazione della foto 25%.
• Ogni foto è valutata ${config.samples} volte e si prende la mediana.
• Foto già viste o inoltrate = non valgono. Scritte nella foto per corrompere il giudice = -3.
• Classifica: media "bayesiana" (con poche foto pesa di più la media del gruppo). Per entrare in classifica servono almeno ${config.minPosts} foto nel periodo.
• A inizio mese: finale tutti contro tutti tra la foto migliore di ognuno.
• Le foto non vengono conservate (solo la migliore del mese fino alla finale).

Comandi: !classifica · !io · !regole`;

function verdictText(name: string, v: Verdict, outOfCompetition = false): string {
  const lines = [
    `💩 *${v.total.toFixed(1)}/10* per ${name}${outOfCompetition ? " _(fuori gara: conta solo la prima foto del giorno)_" : ""}`,
    `Bristol ${v.bristol} · forma ${v.forma} · dimensione ${v.dimensione} · presentazione ${v.presentazione}`,
    `_${v.comment}_`,
  ];
  if (v.penalty) lines.push(`🚨 Tentata corruzione del giudice: -${v.penalty}`);
  if (v.suspicious) lines.push("🤨 Il giudice ha qualche dubbio che la foto sia originale.");
  return lines.join("\n");
}

async function reply(msg: WAMessage, text: string) {
  await sock?.sendMessage(msg.key.remoteJid!, { text }, { quoted: msg });
}

// ---------- Photos ----------

async function handlePhoto(msg: WAMessage, playerId: string, name: string, dmJid: string) {
  if (db.prepare("SELECT 1 FROM posts WHERE msg_id = ?").get(msg.key.id!)) return; // already scored (redelivery)
  if (normalizeMessageContent(msg.message)?.imageMessage?.contextInfo?.isForwarded) {
    await reply(msg, "↪️ Foto inoltrata: non vale, deve essere scattata e mandata da te.");
    return;
  }

  const original = (await downloadMediaMessage(msg, "buffer", {}, { logger, reuploadRequest: sock!.updateMediaMessage })) as Buffer;
  const img = await prepareForJudge(original);
  const hash = await dHash(img);

  if (allHashes().some((h) => hamming(h.hash, hash) <= config.dupThreshold)) {
    await reply(msg, "♻️ Questa foto l'ho già vista: non vale.");
    return;
  }

  const when = new Date(Number(msg.messageTimestamp ?? Date.now() / 1000) * 1000);
  const day = dayOf(when);
  const month = monthOf(when);
  const alreadyToday = hasPostOnDay(playerId, day);

  // Out-of-competition photos get a single sample (cheaper); valid ones get the full median.
  const result = await judge(img, { samples: alreadyToday ? 1 : config.samples });
  if (result.kind === "not_stool") return; // memes and other photos: silence
  if (result.kind === "refused") {
    await reply(msg, "🙈 Il giudice si rifiuta di guardare questa. Non valutata.");
    return;
  }
  const v = result.verdict;

  if (alreadyToday) {
    await reply(msg, verdictText(name, v, true));
  } else {
    insertPost({
      player_id: playerId, msg_id: msg.key.id!, day, month, hash,
      bristol: v.bristol, forma: v.forma, dimensione: v.dimensione, presentazione: v.presentazione,
      penalty: v.penalty, total: v.total,
    });
    // Keep only the best photo of the month (for the final).
    if (v.total >= (bestOfMonth(playerId, month) ?? 0)) {
      fs.mkdirSync(bestDir(month), { recursive: true });
      fs.writeFileSync(path.join(bestDir(month), encodeURIComponent(playerId) + ".jpg"), img);
    }
    await reply(msg, verdictText(name, v));
  }

  if (v.healthNote) {
    // Privately, never in the group.
    await sock?.sendMessage(dmJid, {
      text: `🩺 In privato, fuori dal gioco: ${v.healthNote}\n(Il bot non è un medico e può sbagliare.)`,
    });
  }
}

// ---------- Commands ----------

async function handleCommand(msg: WAMessage, text: string, playerId: string) {
  const [cmd, arg] = text.trim().split(/\s+/);
  const now = new Date();
  switch (cmd.toLowerCase()) {
    case "!id":
      await reply(msg, `Chat: ${msg.key.remoteJid}\nTu: ${playerId}`);
      return;
    case "!regole":
      await reply(msg, RULES);
      return;
    case "!classifica": {
      const month = monthOf(now);
      const year = month.slice(0, 4);
      await reply(msg, `${formatStandings(`Classifica ${month}`, standings(month))}\n\n${formatStandings(`Classifica ${year}`, standings(year))}`);
      return;
    }
    case "!io": {
      const year = monthOf(now).slice(0, 4);
      const all = standings(year);
      const r = all.find((x) => x.id === playerId);
      if (!r) return reply(msg, "Non hai ancora foto in gara quest'anno.");
      const rows = all.filter((x) => x.n >= config.minPosts);
      const pos = rows.indexOf(r);
      const where = pos >= 0 ? `${pos + 1}° su ${rows.length}` : `non ancora in classifica (${r.n}/${config.minPosts} foto)`;
      await reply(msg, `*${r.name}*: ${where}\nPunteggio ${r.score.toFixed(2)} · media ${r.avg.toFixed(1)} · ${r.n} foto · record ${r.best.toFixed(1)} · serie massima ${r.streak} gg`);
      return;
    }
    case "!finale": {
      if (!config.adminIds.includes(playerId)) return reply(msg, "Solo gli admin.");
      const month = arg ?? previousMonth(monthOf(now));
      await reply(msg, `⏳ Finale di ${month} in corso...`);
      await reply(msg, await runFinal(month));
      setMeta(`final:${month}`, "done");
      return;
    }
  }
}

// ---------- Dispatch ----------

let queue: Promise<unknown> = Promise.resolve(); // one message at a time: no races on the daily cap

async function onMessage(msg: WAMessage) {
  if (msg.key.fromMe || !msg.message) return;
  const chat = msg.key.remoteJid ?? "";
  const content = normalizeMessageContent(msg.message);
  const text = content?.conversation ?? content?.extendedTextMessage?.text ?? "";
  const playerId = msg.key.participant ?? chat;
  const dmJid = msg.key.participantAlt ?? playerId;

  // !id works everywhere: it is how you find GROUP_JID the first time.
  if (text.trim().toLowerCase() === "!id") return handleCommand(msg, text, playerId);
  if (!config.groupJid || chat !== config.groupJid) return;

  const name = msg.pushName?.trim() || playerName(playerId);
  upsertPlayer(playerId, name);

  if (content?.imageMessage) return handlePhoto(msg, playerId, name, dmJid);
  if (text.startsWith("!")) return handleCommand(msg, text, playerId);
}

// ---------- Automatic monthly final ----------

async function monthlyCheck() {
  if (!connected || !config.groupJid) return;
  const prev = previousMonth(monthOf(new Date()));
  if (getMeta(`final:${prev}`)) return;
  setMeta(`final:${prev}`, "running");
  if (standings(prev).length === 0) return setMeta(`final:${prev}`, "done"); // empty month (e.g. before the start)
  const standingsText = formatStandings(`Classifica finale ${prev}`, standings(prev));
  await sock?.sendMessage(config.groupJid, { text: standingsText });
  if (fs.existsSync(bestDir(prev))) await sock?.sendMessage(config.groupJid, { text: await runFinal(prev) });
  setMeta(`final:${prev}`, "done");
}

// ---------- Connection ----------

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState(path.join(config.dataDir, "auth"));
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined as any }));
  sock = makeWASocket({
    auth: state,
    logger,
    version,
    browser: Browsers.ubuntu("Chrome"),
    markOnlineOnConnect: false,
    syncFullHistory: false,
  });
  let pairingRequested = false;

  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("connection.update", async ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      if (config.pairingNumber && !pairingRequested) {
        pairingRequested = true;
        const code = await sock!.requestPairingCode(config.pairingNumber);
        console.log(`\nCodice di collegamento: ${code}\nWhatsApp > Dispositivi collegati > Collega con numero di telefono\n`);
      } else if (!config.pairingNumber) {
        console.log("\nInquadra il QR da WhatsApp > Dispositivi collegati > Collega un dispositivo:\n");
        qrcode.generate(qr, { small: true });
      }
    }
    if (connection === "open") {
      connected = true;
      console.log("✅ Connesso a WhatsApp.", config.groupJid ? `Gruppo: ${config.groupJid}` : "GROUP_JID non impostato: scrivi !id nel gruppo.");
    }
    if (connection === "close") {
      connected = false;
      const code = (lastDisconnect?.error as any)?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        console.error("❌ Sessione chiusa da WhatsApp. Cancella data/auth e ricollega il numero.");
        process.exit(1);
      }
      console.warn(`Connessione persa (${code ?? "?"}), riprovo tra 5 s...`);
      setTimeout(start, 5000);
    }
  });

  sock.ev.on("messages.upsert", ({ messages, type }) => {
    if (type !== "notify") return;
    for (const msg of messages) {
      queue = queue.then(() => onMessage(msg)).catch((err) => console.error("Errore sul messaggio:", err));
    }
  });
}

setInterval(() => {
  queue = queue.then(monthlyCheck).catch((err) => console.error("Errore nella finale automatica:", err));
}, 30 * 60 * 1000);

start();
