import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";
import { allHashes, bestOfMonth, hasPostOnDay, insertPost, isKnown, markSeen } from "./db.js";
import { dHash, hamming, prepareForJudge } from "./image.js";
import { judge, type Verdict } from "./judge.js";
import { bestDir, playerFileName } from "./leaderboard.js";

export type Outcome =
  | { kind: "already_seen" }
  | { kind: "duplicate" }
  | { kind: "not_stool" }
  | { kind: "refused" }
  | { kind: "out_of_competition"; verdict: Verdict | null }
  | { kind: "scored"; verdict: Verdict };

/**
 * Same rules for the live bot and the weekly export:
 * already handled -> skip; seen before -> duplicate; one photo per person per day; memes -> ignored.
 */
export async function scorePhoto(p: {
  msgId: string;
  playerId: string;
  original: Buffer;
  day: string; // YYYY-MM-DD
  judgeOutOfCompetition: boolean; // live bot: yes (it replies); export: no (saves money)
}): Promise<Outcome> {
  if (isKnown(p.msgId)) return { kind: "already_seen" };

  const img = await prepareForJudge(p.original);
  const hash = await dHash(img);
  if (allHashes().some((h) => hamming(h.hash, hash) <= config.dupThreshold)) {
    markSeen(p.msgId, "duplicate");
    return { kind: "duplicate" };
  }

  const alreadyToday = hasPostOnDay(p.playerId, p.day);
  if (alreadyToday && !p.judgeOutOfCompetition) {
    markSeen(p.msgId, "out_of_competition");
    return { kind: "out_of_competition", verdict: null };
  }

  // Out-of-competition photos get a single sample (cheaper); valid ones get the full median.
  const result = await judge(img, { samples: alreadyToday ? 1 : config.samples });
  if (result.kind !== "ok") {
    markSeen(p.msgId, result.kind);
    return result;
  }
  const v = result.verdict;
  if (alreadyToday) {
    markSeen(p.msgId, "out_of_competition");
    return { kind: "out_of_competition", verdict: v };
  }

  const month = p.day.slice(0, 7);
  const prevBest = bestOfMonth(p.playerId, month);
  insertPost({
    player_id: p.playerId, msg_id: p.msgId, day: p.day, month, hash,
    bristol: v.bristol, forma: v.forma, dimensione: v.dimensione, presentazione: v.presentazione,
    penalty: v.penalty, total: v.total,
  });
  // Keep only the best photo of the month (for the final).
  if (prevBest === null || v.total > prevBest) {
    fs.mkdirSync(bestDir(month), { recursive: true });
    fs.writeFileSync(path.join(bestDir(month), playerFileName(p.playerId)), img);
  }
  return { kind: "scored", verdict: v };
}
