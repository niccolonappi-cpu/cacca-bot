import fs from "node:fs";
import path from "node:path";
import AdmZip from "adm-zip";
import { config } from "./config.js";

export type PhotoMessage = { day: string; time: string; sender: string; file: string };

const isIgnoredExportEntry = (entryName: string) =>
  entryName.startsWith("__MACOSX/") || entryName.includes("/__MACOSX/") || path.basename(entryName).startsWith("._");

/** Opens a WhatsApp export ("Esporta chat" > "Allega media"): either the .zip or the extracted folder. */
export function openExport(p: string): { chatText: string; readFile: (name: string) => Buffer | null } {
  if (fs.statSync(p).isDirectory()) {
    const files = fs.readdirSync(p).filter((f) => !f.startsWith("._"));
    const fileSet = new Set(files);
    const txt = files.find((f) => f === "_chat.txt") ?? files.find((f) => f.endsWith(".txt"));
    if (!txt) throw new Error(`Nessun file .txt della chat in ${p}`);
    return {
      chatText: fs.readFileSync(path.join(p, txt), "utf8"),
      readFile: (name) => (fileSet.has(name) ? fs.readFileSync(path.join(p, name)) : null),
    };
  }
  const zip = new AdmZip(p);
  const entries = new Map(
    zip
      .getEntries()
      .filter((e) => !e.isDirectory && !isIgnoredExportEntry(e.entryName))
      .map((e) => [path.basename(e.entryName), e]),
  );
  const txt = entries.get("_chat.txt") ?? [...entries.values()].find((e) => e.entryName.endsWith(".txt"));
  if (!txt) throw new Error(`Nessun file .txt della chat in ${p}`);
  return {
    chatText: txt.getData().toString("utf8"),
    readFile: (name) => entries.get(name)?.getData() ?? null,
  };
}

// iPhone:   [19/12/26, 14:32:05] Mario Rossi: ‎<allegato: 00000012-PHOTO-2026-12-19-14-32-05.jpg>
// Android:  19/12/26, 14:32 - Mario Rossi: IMG-20261219-WA0003.jpg (file allegato)
// English:  12/19/26, 2:32 PM - Mario Rossi: IMG-20261219-WA0003.jpg (file attached)
const LINE =
  /^\[?(\d{1,2})[./-](\d{1,2})[./-](\d{2,4}),?\s+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*([AaPp]\.?\s?[Mm]\.?)?\]?\s*(?:[-–]\s*)?([^:]+?):\s(.*)$/;
const IMAGE_FILE = /[\w.-]+\.(?:jpe?g|png|webp)/gi;

export function parsePhotoMessages(chatText: string, fileExists: (name: string) => boolean): PhotoMessage[] {
  const out: PhotoMessage[] = [];
  for (const rawLine of chatText.split(/\r?\n/)) {
    // WhatsApp sprinkles invisible direction marks, BOM and narrow spaces around dates and attachments.
    const line = rawLine.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/[\u202f\u00a0]/g, " ").trim();
    const m = LINE.exec(line);
    if (!m) continue; // continuation of a multi-line message: attachments are never there
    const [, a, b, y, hh, mm, , ampm, sender, text] = m;
    const file = (text.match(IMAGE_FILE) ?? []).find(fileExists);
    if (!file) continue;

    const [d, mo] = config.dateOrder === "mdy" ? [b, a] : [a, b];
    const year = y.length === 2 ? 2000 + Number(y) : Number(y);
    let hour = Number(hh);
    if (ampm) {
      const pm = /^p/i.test(ampm);
      if (pm && hour < 12) hour += 12;
      if (!pm && hour === 12) hour = 0;
    }
    const pad = (n: number | string) => String(n).padStart(2, "0");
    out.push({ day: `${year}-${pad(mo)}-${pad(d)}`, time: `${pad(hour)}:${mm}`, sender: sender.trim(), file });
  }
  return out.sort((x, y) => x.day.localeCompare(y.day) || x.time.localeCompare(y.time));
}
