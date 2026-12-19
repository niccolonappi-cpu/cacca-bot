# cacca-bot

Bot per il gruppo WhatsApp: valuta ogni foto con un modello Claude, tiene la classifica del mese e dell'anno e a inizio mese fa la finale tutti contro tutti.

## Cosa serve

- **Un numero di scorta** con WhatsApp installato su un telefono qualsiasi (anche vecchio). Il bot si collega come "dispositivo collegato" di quel numero. **Mai il numero principale di qualcuno**: il bot usa una libreria non ufficiale (Baileys) e WhatsApp può bannare il numero.
- **Una chiave API di Anthropic** (console.anthropic.com, sezione API Keys) con un po' di credito.
- **Un computer sempre acceso** con Node 22.13 o più recente: un Raspberry Pi, un VPS da pochi euro al mese o un PC che resta acceso.

## Installazione

```bash
git clone https://github.com/niccolonappi-cpu/cacca-bot.git
cd cacca-bot
npm install
cp .env.example .env      # poi metti la chiave API in .env
npm start
```

1. Al primo avvio compare un QR: sul telefono del numero di scorta apri WhatsApp > Dispositivi collegati > Collega un dispositivo e inquadralo. (Su un server senza schermo puoi mettere il numero in `PAIRING_NUMBER` e usare il codice al posto del QR.)
2. Aggiungi il numero di scorta al gruppo.
3. Nel gruppo scrivi `!id`. Il bot risponde con l'id della chat e il tuo.
4. In `.env` metti l'id della chat in `GROUP_JID` e il tuo id in `ADMIN_IDS`, poi riavvia.

Per tenerlo acceso anche dopo un riavvio del computer: `npx pm2 start "npm start" --name cacca-bot && npx pm2 save`.

## Come funziona

- **Voto**: il modello indica il tipo della scala di Bristol, la dimensione e la presentazione della foto. Il totale lo calcola il codice: forma 50% (il Bristol 4 vale 10), dimensione 25%, presentazione 25%. Ogni foto è valutata 3 volte e si prende la mediana.
- **Una foto al giorno a testa**: conta la prima. Le altre ricevono un voto "fuori gara" (valutate una volta sola, costano meno).
- **Meme e altre foto**: se non è una cacca il bot sta zitto.
- **Trucchi**: le foto inoltrate e quelle già viste (anche ricompresse) non valgono. Una scritta nella foto per corrompere il giudice costa -3 punti.
- **Salute**: se il modello vede qualcosa che merita attenzione (sangue, feci nere o molto chiare) manda un messaggio **in privato**, mai nel gruppo.
- **Classifica**: media bayesiana (con poche foto pesa di più la media del gruppo). Per entrare in classifica servono almeno `MIN_POSTS` foto (5 di default).
- **Finale del mese**: il primo del mese il bot pubblica la classifica del mese passato. Poi la foto migliore di ognuno sfida tutte le altre, a coppie e in entrambi gli ordini.
- **Privacy**: le foto non vengono salvate. Fa eccezione la migliore del mese di ognuno, che resta salvata fino alla finale e poi viene cancellata. Nel database restano solo i punteggi e un'impronta (hash) di ogni foto.

Comandi: `!classifica`, `!io`, `!regole`, `!id`, `!finale [AAAA-MM]` (solo admin).

## Prima del 1° gennaio: taratura

1. **Foto di riferimento** (consigliate): scegli 4-6 foto vecchie dalla chat, dalla peggiore alla migliore. Mettile in `anchors/` come `01.jpg`, `02.jpg` e così via, poi crea `anchors/anchors.json` partendo da `anchors.json.example` con i voti che il gruppo ritiene giusti. Il giudice le usa come metro, e così un 7 di marzo vale quanto un 7 di gennaio.
2. **Test dei modelli**: metti 40-60 foto vecchie in una cartella. Se vuoi confrontare il giudice con il gruppo, aggiungi `voti.csv` con le sfide votate dagli amici, una per riga: `foto1.jpg,foto2.jpg,A` (o `B`). Poi lancia:

   ```bash
   npm run calibra -- cartella-foto
   ```

   Per ogni modello (Haiku, Sonnet, Opus) vedi quanto cambia il voto ripetendo la stessa foto (obiettivo sotto 0,5) e quanto la classifica del modello somiglia a quella del gruppo (obiettivo almeno 0,6). Scegli il modello più economico che passa e mettilo in `JUDGE_MODEL`.

## Costi indicativi

Circa 3.000 foto l'anno per 8 persone, 3 valutazioni a foto: con Haiku 5.5 pochi euro l'anno, con Sonnet 5.5 circa 100-150 €, con Opus 5.5 (quello di default) di più. Divisi in 8, comunque poco.

## Impostazioni (.env)

| Voce | Default | Cosa fa |
|---|---|---|
| `JUDGE_MODEL` | `claude-opus-5-5` | Modello giudice |
| `JUDGE_EFFORT` | `low` | Quanto ragiona prima di votare |
| `JUDGE_SAMPLES` | `3` | Valutazioni per foto |
| `MIN_POSTS` | `5` | Foto minime per la classifica |
| `BAYES_C` | `5` | Quanto pesa la media del gruppo |
| `DUP_THRESHOLD` | `20` | Sensibilità foto doppie (su 256) |
| `TIMEZONE` | `Europe/Rome` | Per decidere quando cambia il giorno |
