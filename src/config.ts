import fs from "node:fs";

if (fs.existsSync(".env")) process.loadEnvFile(".env");

const env = (name: string, fallback = "") => (process.env[name] || fallback).trim(); // empty = not set

function enumEnv<T extends string>(name: string, allowed: readonly T[], fallback: T): T {
  const value = env(name, fallback);
  if (!(allowed as readonly string[]).includes(value)) {
    throw new Error(`Valore non valido per ${name} in .env: "${value}" (ammessi: ${allowed.join(", ")}).`);
  }
  return value as T;
}

function numEnv(name: string, fallback: string, min: number): number {
  const raw = env(name, fallback);
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min) {
    throw new Error(`Valore non valido per ${name} in .env: "${raw}" (serve un numero >= ${min}).`);
  }
  return value;
}

const startDate = env("START_DATE", "2027-01-01");
if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
  throw new Error(`Valore non valido per START_DATE in .env: "${startDate}" (usa il formato AAAA-MM-GG).`);
}

const provider = enumEnv("JUDGE_PROVIDER", ["ollama", "anthropic"] as const, "ollama");

export const config = {
  // "ollama" = free model on this computer; "anthropic" = Claude via API (paid, more accurate).
  provider,
  ollamaUrl: env("OLLAMA_URL", "http://127.0.0.1:11434").replace(/\/+$/, ""),
  // Model used as the judge. Change it after running `npm run calibra`.
  model: env("JUDGE_MODEL", provider === "ollama" ? "gemma3:4b" : "claude-opus-5-5"),
  effort: enumEnv("JUDGE_EFFORT", ["low", "medium", "high"] as const, "low"),
  // The local model at temperature 0 always gives the same answer: one vote is enough.
  samples: Math.floor(numEnv("JUDGE_SAMPLES", provider === "ollama" ? "1" : "3", 1)),

  // --- Live bot only (src/bot.ts) ---
  // Group JID (…@g.us). Leave empty the first time and type !id in the group.
  groupJid: env("GROUP_JID"),
  // Who may use admin commands (ids printed by !id), comma separated.
  adminIds: env("ADMIN_IDS").split(",").map((s) => s.trim()).filter(Boolean),
  // Optional: link the bot with a pairing code instead of a QR (e.g. 393331234567).
  pairingNumber: env("PAIRING_NUMBER"),

  timezone: env("TIMEZONE", "Europe/Rome"),
  // Export: photos before this day are ignored; date order in the chat file (dmy for Italian phones, mdy for US).
  startDate,
  dateOrder: enumEnv("DATE_ORDER", ["dmy", "mdy"] as const, "dmy"),
  // Shrinks the leaderboard average toward the group mean (higher = harsher on people with few posts).
  bayesC: numEnv("BAYES_C", "5", 0),
  // Minimum photos in the period to appear in the leaderboard.
  minPosts: Math.floor(numEnv("MIN_POSTS", "5", 1)),
  // Max Hamming distance (out of 256) to count two photos as the same.
  dupThreshold: numEnv("DUP_THRESHOLD", "20", 0),

  dataDir: env("DATA_DIR", "data"),
  anchorsDir: env("ANCHORS_DIR", "anchors"),
};

fs.mkdirSync(config.dataDir, { recursive: true });
