/**
 * Pre-launch test: scores a folder of old photos several times with one or more models
 * and compares them with the group's votes.
 *
 *   npm run calibra -- <photo-folder> [model1 model2 ...]
 *
 * In the folder, optionally, voti.csv with one line per vote:  photoA.jpg,photoB.jpg,A   (or B)
 * Output: stability of each model (std dev between repeats) and agreement with the group (Spearman).
 */
import "./errori.js";
import fs from "node:fs";
import path from "node:path";
import { prepareForJudge } from "./image.js";
import { config } from "./config.js";
import { aggregate, scoreOnce, type RawScore } from "./judge.js";

const [dir, ...modelsArg] = process.argv.slice(2);
if (!dir) {
  console.error("Uso: npm run calibra -- <cartella-foto> [modello ...]");
  process.exit(1);
}
const models = modelsArg.length
  ? modelsArg
  : config.provider === "ollama"
    ? [config.model]
    : ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"];
const REPEATS = config.provider === "ollama" ? 1 : 3; // the local model at temperature 0 always answers the same

const files = fs.readdirSync(dir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort();
const images = new Map<string, Buffer>();
for (const f of files) images.set(f, await prepareForJudge(fs.readFileSync(path.join(dir, f))));

// ---------- Group votes -> Bradley-Terry strengths ----------

function bradleyTerry(votes: [string, string, "A" | "B"][]): Map<string, number> {
  const items = [...new Set(votes.flatMap(([a, b]) => [a, b]))];
  const wins = new Map(items.map((i) => [i, 0]));
  const games = new Map<string, number>(); // "a|b" -> number of matches
  for (const [a, b, w] of votes) {
    wins.set(w === "A" ? a : b, wins.get(w === "A" ? a : b)! + 1);
    const k = [a, b].sort().join("|");
    games.set(k, (games.get(k) ?? 0) + 1);
  }
  let p = new Map(items.map((i) => [i, 1]));
  for (let iter = 0; iter < 200; iter++) {
    const next = new Map<string, number>();
    for (const i of items) {
      let denom = 0;
      for (const [k, n] of games) {
        const [a, b] = k.split("|");
        if (a !== i && b !== i) continue;
        const j = a === i ? b : a;
        denom += n / (p.get(i)! + p.get(j)!);
      }
      next.set(i, (wins.get(i)! + 0.1) / denom); // +0.1 so an item that never won doesn't collapse to 0
    }
    const sum = [...next.values()].reduce((x, y) => x + y, 0);
    p = new Map([...next].map(([k, v]) => [k, (v / sum) * items.length]));
  }
  return p;
}

function rank(xs: number[]): number[] {
  const idx = xs.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
  const r = new Array(xs.length);
  for (let i = 0; i < idx.length; ) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
}
function spearman(a: number[], b: number[]): number {
  const ra = rank(a), rb = rank(b);
  const ma = ra.reduce((s, x) => s + x, 0) / ra.length, mb = rb.reduce((s, x) => s + x, 0) / rb.length;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < ra.length; i++) {
    num += (ra[i] - ma) * (rb[i] - mb);
    da += (ra[i] - ma) ** 2;
    db += (rb[i] - mb) ** 2;
  }
  return num / Math.sqrt(da * db);
}

const votesFile = path.join(dir, "voti.csv");
const human = fs.existsSync(votesFile)
  ? bradleyTerry(
      fs.readFileSync(votesFile, "utf8").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"))
        .map((l) => l.split(",").map((s) => s.trim()) as [string, string, "A" | "B"]),
    )
  : null;

// ---------- Scoring ----------

const csv: string[] = ["modello,foto,ripetizione,totale"];
console.log(`${files.length} foto, ${REPEATS} ripetizioni per modello.\n`);

for (const model of models) {
  const totalsByFile = new Map<string, number[]>();
  let refusals = 0;
  for (const f of files) {
    const totals: number[] = [];
    for (let r = 0; r < REPEATS; r++) {
      const s: RawScore | null = await scoreOnce(images.get(f)!, model);
      if (!s || !s.is_stool_photo) {
        refusals++;
        continue;
      }
      const t = aggregate([s]).total;
      totals.push(t);
      csv.push(`${model},${f},${r + 1},${t}`);
    }
    totalsByFile.set(f, totals);
    process.stdout.write(".");
  }

  const sds = [...totalsByFile.values()].filter((t) => t.length > 1).map((t) => {
    const m = t.reduce((a, b) => a + b, 0) / t.length;
    return Math.sqrt(t.reduce((a, b) => a + (b - m) ** 2, 0) / (t.length - 1));
  });
  const meanSd = sds.reduce((a, b) => a + b, 0) / (sds.length || 1);
  let line = `\n${model}: ` + (REPEATS > 1 ? `deviazione tra ripetizioni ${meanSd.toFixed(2)} punti (obiettivo < 0.5), ` : "") + `rifiuti/non valide ${refusals}`;

  if (human) {
    const common = files.filter((f) => human.has(f) && totalsByFile.get(f)!.length);
    const med = (t: number[]) => [...t].sort((a, b) => a - b)[Math.floor(t.length / 2)];
    const rho = spearman(common.map((f) => med(totalsByFile.get(f)!)), common.map((f) => human.get(f)!));
    line += `, accordo con il gruppo (Spearman) ${rho.toFixed(2)} su ${common.length} foto (obiettivo >= 0.6)`;
  }
  console.log(line);
}

fs.writeFileSync(path.join(dir, "calibrazione.csv"), csv.join("\n"));
console.log(`\nDettaglio in ${path.join(dir, "calibrazione.csv")}`);
