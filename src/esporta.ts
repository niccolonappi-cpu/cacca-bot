/**
 * Exports all recorded scores to a CSV file:
 *   npm run esporta
 *   npm run esporta -- backup.csv
 */
import "./errori.js";
import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";
import { allPosts } from "./db.js";
import { formatPostsCsv } from "./leaderboard.js";

const outFile = process.argv[2] ?? path.join(config.dataDir, "classifica.csv");
const rows = allPosts();
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, formatPostsCsv(rows), "utf8");
console.log(`Esportate ${rows.length} foto in ${outFile}`);
