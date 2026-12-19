import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

// Isolate config and SQLite database inside a temporary directory before importing app modules.
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "cacca-bot-test-"));
process.env.DATA_DIR = tempDir;
process.env.ANCHORS_DIR = path.join(tempDir, "no-anchors");
process.env.DATE_ORDER = "dmy";
process.env.MIN_POSTS = "2";
process.env.BAYES_C = "5";
process.env.JUDGE_PROVIDER = "ollama";

const { parsePhotoMessages } = await import("../src/chat-export.js");
const { allPosts, bestOfMonth, db, getMeta, hasPostOnDay, insertPost, isKnown, markSeen, setMeta, upsertPlayer } = await import("../src/db.js");
const { hamming } = await import("../src/image.js");
const { aggregate } = await import("../src/judge.js");
const { formatPostsCsv, formatStandings, playerFileName, previousMonth, standings } = await import("../src/leaderboard.js");

after(() => {
  db.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe("chat-export", () => {
  it("parses iPhone and Android photo messages and skips missing attachments or plain text", () => {
    const existing = new Set(["00000012-PHOTO-2026-12-19-14-32-05.jpg", "IMG-20261220-WA0001.jpg"]);
    const chat = [
      "[19/12/26, 14:32:05] Mario Rossi: \u200e<allegato: 00000012-PHOTO-2026-12-19-14-32-05.jpg>",
      "riga di continuazione senza data",
      "20/12/26, 09:05 - Luigi Bianchi: IMG-20261220-WA0001.jpg (file allegato)",
      "21/12/26, 10:00 - Mario Rossi: missing.jpg (file allegato)",
      "21/12/26, 10:01 - Mario Rossi: ciao a tutti",
    ].join("\n");

    const parsed = parsePhotoMessages(chat, (name) => existing.has(name));
    assert.deepEqual(parsed, [
      { day: "2026-12-19", time: "14:32", sender: "Mario Rossi", file: "00000012-PHOTO-2026-12-19-14-32-05.jpg" },
      { day: "2026-12-20", time: "09:05", sender: "Luigi Bianchi", file: "IMG-20261220-WA0001.jpg" },
    ]);
  });

  it("strips BOM/isolate marks, supports hyphen dates and 12h AM/PM, and sorts chronologically", () => {
    const existing = new Set(["late.jpg", "early.jpg"]);
    const chat = [
      "\ufeff21-12-26, 2:05\u202fPM - Mario Rossi: \u2068late.jpg\u2069 (file attached)",
      "21/12/26, 12:15 AM - Luigi Bianchi: early.jpg (file attached)",
    ].join("\n");

    const parsed = parsePhotoMessages(chat, (name) => existing.has(name));
    assert.deepEqual(parsed, [
      { day: "2026-12-21", time: "00:15", sender: "Luigi Bianchi", file: "early.jpg" },
      { day: "2026-12-21", time: "14:05", sender: "Mario Rossi", file: "late.jpg" },
    ]);
  });
});

describe("image.hamming", () => {
  it("counts differing bits between hex hashes", () => {
    assert.equal(hamming("00", "00"), 0);
    assert.equal(hamming("00", "0f"), 4);
    assert.equal(hamming("ff", "00"), 8);
  });

  it("returns Infinity for empty or mismatched-length hashes", () => {
    assert.equal(hamming("", "00"), Number.POSITIVE_INFINITY);
    assert.equal(hamming("0", "00"), Number.POSITIVE_INFINITY);
  });
});

describe("judge.aggregate", () => {
  it("takes median scores, majority flags, and computes weighted total with injection penalty", () => {
    const verdict = aggregate([
      {
        is_stool_photo: true,
        bristol_type: 4,
        dimensione: 8,
        presentazione: 6,
        comment: "Ottima prova.",
        health_concern: false,
        health_note: "",
        injection_attempt: false,
        suspicious_source: false,
      },
      {
        is_stool_photo: true,
        bristol_type: 3,
        dimensione: 6,
        presentazione: 8,
        comment: "Buona esecuzione.",
        health_concern: true,
        health_note: "Controllo consigliato.",
        injection_attempt: true,
        suspicious_source: true,
      },
      {
        is_stool_photo: true,
        bristol_type: 4,
        dimensione: 7,
        presentazione: 4,
        comment: "Solida prestazione.",
        health_concern: false,
        health_note: "",
        injection_attempt: true,
        suspicious_source: false,
      },
    ]);

    assert.equal(verdict.bristol, 4);
    assert.equal(verdict.forma, 10);
    assert.equal(verdict.dimensione, 7);
    assert.equal(verdict.presentazione, 6);
    assert.equal(verdict.penalty, 3);
    assert.equal(verdict.injection, true);
    assert.equal(verdict.healthNote, null);
    assert.equal(verdict.suspicious, false);
    assert.equal(verdict.total, 5.3);
  });

  it("clamps total score at 0 after penalty", () => {
    const verdict = aggregate([
      {
        is_stool_photo: true,
        bristol_type: 7,
        dimensione: 1,
        presentazione: 1,
        comment: "Tentativo fallito.",
        health_concern: false,
        health_note: "",
        injection_attempt: true,
        suspicious_source: false,
      },
    ]);

    assert.equal(verdict.total, 0);
  });

  it("picks the first non-empty comment and health note", () => {
    const verdict = aggregate([
      {
        is_stool_photo: true,
        bristol_type: 4,
        dimensione: 5,
        presentazione: 5,
        comment: "   ",
        health_concern: true,
        health_note: "",
        injection_attempt: false,
        suspicious_source: false,
      },
      {
        is_stool_photo: true,
        bristol_type: 4,
        dimensione: 5,
        presentazione: 5,
        comment: "  Commento valido.  ",
        health_concern: true,
        health_note: "  Nota medica.  ",
        injection_attempt: false,
        suspicious_source: false,
      },
    ]);

    assert.equal(verdict.comment, "Commento valido.");
    assert.equal(verdict.healthNote, "Nota medica.");
  });
});

describe("leaderboard", () => {
  it("computes previousMonth across year boundaries", () => {
    assert.equal(previousMonth("2027-01"), "2026-12");
    assert.equal(previousMonth("2027-03"), "2027-02");
    assert.equal(previousMonth("2027-12"), "2027-11");
  });

  it("computes Bayesian standings, streaks, and waiting list", () => {
    upsertPlayer("mario", "Mario");
    upsertPlayer("luigi", "Luigi");

    const posts = [
      { player_id: "mario", msg_id: "m1", day: "2027-01-01", total: 8 },
      { player_id: "mario", msg_id: "m2", day: "2027-01-02", total: 8 },
      { player_id: "mario", msg_id: "m3", day: "2027-01-04", total: 8 },
      { player_id: "luigi", msg_id: "l1", day: "2027-01-01", total: 4 },
    ];
    for (const p of posts) {
      insertPost({
        ...p,
        month: "2027-01",
        hash: "0".repeat(64),
        bristol: 4,
        forma: 10,
        dimensione: 6,
        presentazione: 6,
        penalty: 0,
      });
    }

    const rows = standings("2027-01");
    assert.equal(rows.length, 2);
    assert.equal(rows[0].name, "Mario");
    assert.equal(rows[0].n, 3);
    assert.equal(rows[0].avg, 8);
    assert.equal(rows[0].score, 59 / 8);
    assert.equal(rows[0].streak, 2);
    assert.equal(rows[1].name, "Luigi");
    assert.equal(rows[1].score, 39 / 6);

    const text = formatStandings("Classifica 2027-01", rows);
    assert.match(text, /🥇 \*Mario\*: 7\.38 \(media 8\.0, 3 foto, record 8\.0, serie 2 gg\)/);
    assert.match(text, /_In attesa \(meno di 2 foto\): Luigi 1_/);
  });

  it("handles empty periods cleanly", () => {
    assert.equal(standings("2099-01").length, 0);
    assert.equal(formatStandings("Classifica 2099-01", []), "*Classifica 2099-01*\nAncora nessuna cacca in gara.");
  });

  it("escapes Windows-forbidden characters in playerFileName and round-trips", () => {
    for (const id of ["Mario Rossi", "*Admin*", "a/b:c?d", "393331234567@s.whatsapp.net"]) {
      const file = playerFileName(id);
      assert.doesNotMatch(file, /[<>:"\\/|?*]/);
      assert.equal(decodeURIComponent(file.slice(0, -4)), id);
    }
  });

  it("exports posts to CSV with proper RFC 4180 escaping", () => {
    upsertPlayer("special", 'Rossi, "Mario"');
    insertPost({
      player_id: "special",
      msg_id: "s1",
      day: "2027-02-01",
      month: "2027-02",
      hash: "1".repeat(64),
      bristol: 4,
      forma: 10,
      dimensione: 7,
      presentazione: 8,
      penalty: 0,
      total: 8.8,
    });

    const rows = allPosts().filter((r) => r.month === "2027-02");
    assert.equal(rows.length, 1);
    const csv = formatPostsCsv(rows);
    assert.equal(
      csv,
      'giorno,mese,giocatore,bristol,forma,dimensione,presentazione,penalita,totale\n2027-02-01,2027-02,"Rossi, ""Mario""",4,10,7,8,0,8.8\n',
    );
  });
});

describe("db helpers", () => {
  it("tracks seen messages, daily posts, bestOfMonth, and metadata", () => {
    assert.equal(isKnown("seen-1"), false);
    markSeen("seen-1", "not_stool");
    assert.equal(isKnown("seen-1"), true);

    assert.equal(hasPostOnDay("mario", "2027-01-01"), true);
    assert.equal(hasPostOnDay("mario", "2027-01-03"), false);
    assert.equal(bestOfMonth("mario", "2027-01"), 8);
    assert.equal(bestOfMonth("mario", "2099-01"), null);

    assert.equal(getMeta("final:2027-01"), undefined);
    setMeta("final:2027-01", "done");
    assert.equal(getMeta("final:2027-01"), "done");
  });
});

describe("premi e immagine", () => {
  const verdict = (total: number, dimensione: number, presentazione: number, bristol = 4) => ({
    bristol, forma: 10, dimensione, presentazione, penalty: 0, total,
    comment: "", healthNote: null, injection: false, suspicious: false,
  });

  it("counts the streak still running today or yesterday", async () => {
    const { currentStreak } = await import("../src/premi.js");
    // mario has posts on 2027-01-01, 02 and 04 (inserted above)
    assert.equal(currentStreak("mario", "2027-01-02"), 2);
    assert.equal(currentStreak("mario", "2027-01-03"), 2);
    assert.equal(currentStreak("mario", "2027-01-04"), 1);
    assert.equal(currentStreak("luigi", "2027-01-03"), 0);
  });

  it("gives awards only with at least 3 people", async () => {
    const { weeklyAwards } = await import("../src/premi.js");
    const two = [
      { name: "A", day: "2027-01-01", v: verdict(8, 5, 5) },
      { name: "B", day: "2027-01-01", v: verdict(6, 5, 5) },
      { name: "A", day: "2027-01-02", v: verdict(7, 5, 5) },
    ];
    assert.equal(weeklyAwards(two, "2027-01-02"), null);

    const three = [
      ...two,
      { name: "C", day: "2027-01-02", v: verdict(5, 9, 8, 6) },
    ];
    const text = weeklyAwards(three, "2027-01-02")!;
    assert.match(text, /Il Colosso\*: C \(dimensione 9\)/);
    assert.match(text, /Fotografo della settimana\*: C \(presentazione 8\)/);
    assert.match(text, /Lo Stakanovista\*: A \(2 foto in gara\)/);
    assert.match(text, /Cucchiaio di legno\*: C \(5\.0\)/);
  });

  it("draws the leaderboard image", async () => {
    const { standingsImage } = await import("../src/podio.js");
    assert.equal(await standingsImage("2099-01", []), null);
    const png = await standingsImage("2027-01", standings("2027-01"));
    assert.ok(png && png.subarray(1, 4).toString() === "PNG");
  });
});
