import { config } from "./config.js";
import type { Verdict } from "./judge.js";

export const RULES = `📜 *Regole*
• Si vota una foto al giorno a testa: la prima del giorno.
• Voto su 10: forma (scala di Bristol, il tipo 4 è l'ideale) 50%, dimensione 25%, presentazione della foto 25%.
${config.samples > 1 ? `• Ogni foto è valutata ${config.samples} volte e si prende la mediana.\n` : ""}• Foto già viste = non valgono. Scritte nella foto per corrompere il giudice = -3.
• Classifica: media "bayesiana" (con poche foto pesa di più la media del gruppo). Per entrare in classifica servono almeno ${config.minPosts} foto nel periodo.
• A inizio mese: finale tutti contro tutti tra la foto migliore di ognuno.
• Le foto non vengono conservate (solo la migliore del mese fino alla finale).`;

export function verdictText(name: string, v: Verdict, outOfCompetition = false): string {
  const lines = [
    `💩 *${v.total.toFixed(1)}/10* per ${name}${outOfCompetition ? " _(fuori gara: conta solo la prima foto del giorno)_" : ""}`,
    `Bristol ${v.bristol} · forma ${v.forma} · dimensione ${v.dimensione} · presentazione ${v.presentazione}`,
    `_${v.comment}_`,
  ];
  if (v.penalty) lines.push(`🚨 Tentata corruzione del giudice: -${v.penalty}`);
  if (v.suspicious) lines.push("🤨 Il giudice ha qualche dubbio che la foto sia originale.");
  return lines.join("\n");
}
