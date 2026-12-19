import fs from "node:fs";

if (fs.existsSync(".env")) process.loadEnvFile(".env");

const env = (name: string, fallback = "") => (process.env[name] || fallback).trim(); // empty = not set

export const config = {
  // "ollama" = free model on this computer; "anthropic" = Claude via API (paid, more accurate).
  provider: env("JUDGE_PROVIDER", "ollama") as "ollama" | "anthropic",
  ollamaUrl: env("OLLAMA_URL", "http://127.0.0.1:11434"),
  // Model used as the judge. Change it after running `npm run calibra`.
  model: env("JUDGE_MODEL", env("JUDGE_PROVIDER", "ollama") === "ollama" ? "gemma3:4b" : "claude-opus-5-5"),
  effort: env("JUDGE_EFFORT", "low") as "low" | "medium" | "high",
  // The local model at temperature 0 always gives the same answer: one vote is enough.
  samples: Number(env("JUDGE_SAMPLES", env("JUDGE_PROVIDER", "ollama") === "ollama" ? "1" : "3")),

  // --- Live bot only (src/bot.ts) ---
  // Group JID (…@g.us). Leave empty the first time and type !id in the group.
  groupJid: env("GROUP_JID"),
  // Who may use admin commands (ids printed by !id), comma separated.
  adminIds: env("ADMIN_IDS").split(",").map((s) => s.trim()).filter(Boolean),
  // Optional: link the bot with a pairing code instead of a QR (e.g. 393331234567).
  pairingNumber: env("PAIRING_NUMBER"),

  timezone: env("TIMEZONE", "Europe/Rome"),
  // Export: photos before this day are ignored; date order in the chat file (dmy for Italian phones, mdy for US).
  startDate: env("START_DATE", "2027-01-01"),
  dateOrder: env("DATE_ORDER", "dmy") as "dmy" | "mdy",
  // Shrinks the leaderboard average toward the group mean (higher = harsher on people with few posts).
  bayesC: Number(env("BAYES_C", "5")),
  // Minimum photos in the period to appear in the leaderboard.
  minPosts: Number(env("MIN_POSTS", "5")),
  // Max Hamming distance (out of 256) to count two photos as the same.
  dupThreshold: Number(env("DUP_THRESHOLD", "20")),

  dataDir: env("DATA_DIR", "data"),
  anchorsDir: env("ANCHORS_DIR", "anchors"),
};

fs.mkdirSync(config.dataDir, { recursive: true });
