import sharp from "sharp";
import { config } from "./config.js";
import type { Row } from "./leaderboard.js";

const W = 1080, H = 1350; // portrait: WhatsApp shows it big

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// Emoji in contact names would come out as empty squares in the image: drop them.
const clean = (s: string, max: number) => {
  const t = s.replace(/[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\u200d\ufe0f]/gu, "").trim() || "?";
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
};

function periodLabel(period: string): string {
  if (/^\d{4}$/.test(period)) return `anno ${period}`;
  const [y, m] = period.split("-").map(Number);
  return new Intl.DateTimeFormat("it-IT", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
}

/** PNG of the leaderboard: podium for the top 3, list for the others, waiting list at the bottom. */
export async function standingsImage(period: string, all: Row[]): Promise<Buffer | null> {
  if (all.length === 0) return null;
  const ranked = all.filter((r) => r.n >= config.minPosts);
  const waiting = all.filter((r) => r.n < config.minPosts);
  const font = `font-family="DejaVu Sans, Segoe UI, Arial, Helvetica, sans-serif"`;
  const parts: string[] = [];

  parts.push(`<rect width="${W}" height="${H}" fill="#2b1d12"/>`);
  parts.push(`<rect x="30" y="30" width="${W - 60}" height="${H - 60}" rx="36" fill="#f5ecd9"/>`);
  parts.push(`<text x="${W / 2}" y="130" ${font} font-size="76" font-weight="bold" fill="#5a3a1e" text-anchor="middle">CLASSIFICA</text>`);
  parts.push(`<text x="${W / 2}" y="190" ${font} font-size="40" fill="#8a6a4a" text-anchor="middle">${esc(periodLabel(period))}</text>`);

  // Podium: 2nd left, 1st centre, 3rd right.
  const slots = [
    { idx: 1, x: 120, h: 210, color: "#b8bcc2" },
    { idx: 0, x: 400, h: 290, color: "#e0b43a" },
    { idx: 2, x: 680, h: 160, color: "#c98a4b" },
  ];
  const base = 700;
  for (const s of slots) {
    const r = ranked[s.idx];
    if (!r) continue;
    const top = base - s.h;
    parts.push(`<rect x="${s.x}" y="${top}" width="280" height="${s.h}" rx="14" fill="#7a5230"/>`);
    parts.push(`<text x="${s.x + 140}" y="${top + 78}" ${font} font-size="64" font-weight="bold" fill="#f5ecd9" text-anchor="middle">${s.idx + 1}</text>`);
    parts.push(`<text x="${s.x + 140}" y="${top + 130}" ${font} font-size="36" fill="#f5ecd9" text-anchor="middle">${r.score.toFixed(2)}</text>`);
    parts.push(`<circle cx="${s.x + 140}" cy="${top - 120}" r="46" fill="${s.color}" stroke="#5a3a1e" stroke-width="4"/>`);
    parts.push(`<text x="${s.x + 140}" y="${top - 104}" ${font} font-size="44" font-weight="bold" fill="#5a3a1e" text-anchor="middle">${s.idx + 1}</text>`);
    parts.push(`<text x="${s.x + 140}" y="${top - 36}" ${font} font-size="38" font-weight="bold" fill="#3b2614" text-anchor="middle">${esc(clean(r.name, 11))}</text>`);
  }
  if (ranked.length === 0) {
    parts.push(`<text x="${W / 2}" y="450" ${font} font-size="40" fill="#8a6a4a" text-anchor="middle">Nessuno ha ancora ${config.minPosts} foto</text>`);
  }
  parts.push(`<rect x="90" y="${base}" width="${W - 180}" height="8" rx="4" fill="#5a3a1e"/>`);

  // Everyone else.
  let y = 790;
  for (const [i, r] of ranked.slice(3, 10).entries()) {
    parts.push(`<text x="130" y="${y}" ${font} font-size="38" fill="#3b2614">${i + 4}. ${esc(clean(r.name, 20))}</text>`);
    parts.push(`<text x="${W - 130}" y="${y}" ${font} font-size="38" font-weight="bold" fill="#3b2614" text-anchor="end">${r.score.toFixed(2)}</text>`);
    y += 58;
  }
  if (waiting.length) {
    const names = waiting.map((r) => `${clean(r.name, 14)} (${r.n})`).join(", ");
    parts.push(`<text x="${W / 2}" y="${Math.max(y + 20, 1180)}" ${font} font-size="28" fill="#8a6a4a" text-anchor="middle">In attesa di ${config.minPosts} foto: ${esc(clean(names, 60))}</text>`);
  }
  parts.push(`<text x="${W / 2}" y="${H - 70}" ${font} font-size="26" fill="#a88a6a" text-anchor="middle">punteggio = media bayesiana · cacca-bot</text>`);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${parts.join("")}</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
