import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config } from "./config.js";

export const db = new DatabaseSync(path.join(config.dataDir, "classifica.db"));

db.exec(`
  CREATE TABLE IF NOT EXISTS players (
    id   TEXT PRIMARY KEY,
    name TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS posts (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    player_id     TEXT NOT NULL,
    msg_id        TEXT NOT NULL UNIQUE,
    day           TEXT NOT NULL,      -- YYYY-MM-DD in the group's timezone
    month         TEXT NOT NULL,      -- YYYY-MM
    hash          TEXT NOT NULL,      -- 256-bit dHash (16x16), hex
    bristol       INTEGER NOT NULL,
    forma         REAL NOT NULL,
    dimensione    REAL NOT NULL,
    presentazione REAL NOT NULL,
    penalty       REAL NOT NULL,
    total         REAL NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS posts_player_day ON posts(player_id, day);
  CREATE TABLE IF NOT EXISTS seen (   -- photos already handled but not in the leaderboard (memes, extra photos, duplicates)
    msg_id TEXT PRIMARY KEY,
    reason TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS meta (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

export type Post = {
  player_id: string;
  msg_id: string;
  day: string;
  month: string;
  hash: string;
  bristol: number;
  forma: number;
  dimensione: number;
  presentazione: number;
  penalty: number;
  total: number;
};

export function upsertPlayer(id: string, name: string) {
  db.prepare(
    "INSERT INTO players(id, name) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name",
  ).run(id, name);
}

export function playerName(id: string): string {
  const row = db.prepare("SELECT name FROM players WHERE id = ?").get(id) as { name: string } | undefined;
  return row?.name ?? id.split("@")[0];
}

export function insertPost(p: Post) {
  db.prepare(
    `INSERT INTO posts(player_id, msg_id, day, month, hash, bristol, forma, dimensione, presentazione, penalty, total)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(p.player_id, p.msg_id, p.day, p.month, p.hash, p.bristol, p.forma, p.dimensione, p.presentazione, p.penalty, p.total);
}

export function isKnown(msgId: string): boolean {
  return !!(
    db.prepare("SELECT 1 FROM posts WHERE msg_id = ?").get(msgId) || db.prepare("SELECT 1 FROM seen WHERE msg_id = ?").get(msgId)
  );
}

export function markSeen(msgId: string, reason: string) {
  db.prepare("INSERT OR IGNORE INTO seen(msg_id, reason) VALUES (?, ?)").run(msgId, reason);
}

export function hasPostOnDay(playerId: string, day: string): boolean {
  return !!db.prepare("SELECT 1 FROM posts WHERE player_id = ? AND day = ?").get(playerId, day);
}

export function daysOfPlayer(playerId: string): string[] {
  return (db.prepare("SELECT DISTINCT day FROM posts WHERE player_id = ? ORDER BY day").all(playerId) as { day: string }[]).map((r) => r.day);
}

export function allHashes(): { hash: string; player_id: string; day: string }[] {
  return db.prepare("SELECT hash, player_id, day FROM posts").all() as any;
}

export type PostRow = {
  day: string;
  month: string;
  name: string;
  bristol: number;
  forma: number;
  dimensione: number;
  presentazione: number;
  penalty: number;
  total: number;
};

export function allPosts(): PostRow[] {
  return db
    .prepare(
      `SELECT p.day, p.month, COALESCE(pl.name, p.player_id) AS name, p.bristol, p.forma, p.dimensione, p.presentazione, p.penalty, p.total
       FROM posts p
       LEFT JOIN players pl ON pl.id = p.player_id
       ORDER BY p.day, p.id`,
    )
    .all() as unknown as PostRow[];
}

export function postsInPeriod(prefix: string): { player_id: string; total: number; day: string }[] {
  // prefix "2027" = whole year, "2027-03" = one month
  return db.prepare("SELECT player_id, total, day FROM posts WHERE day LIKE ? ORDER BY day").all(`${prefix}%`) as any;
}

export function bestOfMonth(playerId: string, month: string): number | null {
  const row = db.prepare("SELECT MAX(total) AS best FROM posts WHERE player_id = ? AND month = ?").get(playerId, month) as {
    best: number | null;
  };
  return row.best;
}

export function getMeta(key: string): string | undefined {
  return (db.prepare("SELECT value FROM meta WHERE key = ?").get(key) as { value: string } | undefined)?.value;
}

export function setMeta(key: string, value: string) {
  db.prepare("INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
}
