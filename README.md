# cacca-bot

Classifica delle cacche del gruppo WhatsApp: un modello Claude vota ogni foto, il programma tiene la classifica del mese e dell'anno e a inizio mese fa la finale tutti contro tutti.

Nel gruppo non entra nessun bot. Una volta a settimana esporti la chat dal telefono, lanci un comando sul computer e incolli nel gruppo il messaggio che ti prepara.

## Cosa serve

- Un PC o un Mac (non deve restare acceso, serve solo quando aggiorni la classifica).
- Una chiave API di Anthropic: su console.anthropic.com vai in API Keys e crea una chiave. Ricarica un po' di credito, bastano pochi euro per iniziare.

## Installazione (una volta sola)

1. Installa **Node.js** (versione LTS) da nodejs.org.
2. Apri il Terminale (Mac) o il Prompt dei comandi (Windows) e scrivi:

   ```bash
   git clone https://github.com/niccolonappi-cpu/cacca-bot.git
   cd cacca-bot
   npm install
   ```

   Se `git` non c'è, su GitHub premi *Code > Download ZIP*, estrai la cartella ed entraci con `cd`.
3. Copia `.env.example` in un nuovo file `.env` e incolla la chiave dopo `ANTHROPIC_API_KEY=`.

## Ogni settimana

1. **Sul telefono**, nella chat del gruppo:
   - **iPhone**: tocca il nome del gruppo > *Esporta chat* > *Allega media*, poi mandalo al computer (AirDrop, mail, Drive).
   - **Android**: ⋮ > *Altro* > *Esporta chat* > *Includi file multimediali*, poi mandalo al computer.
2. **Sul computer**, dentro la cartella `cacca-bot`:

   ```bash
   npm run importa -- "percorso/del/file/WhatsApp Chat - Gruppo.zip"
   ```

   (Puoi anche trascinare il file nel Terminale dopo `--` per scrivere il percorso.)
3. Il programma vota solo le foto nuove e stampa il messaggio da incollare nel gruppo: le migliori della settimana, la classifica del mese e dell'anno, e la finale quando un mese è finito. Lo stesso testo lo salva anche in `data/da-incollare.txt`.

Esporta sempre dallo **stesso telefono**: i giocatori sono riconosciuti dal nome con cui compaiono nella chat, e su un altro telefono i nomi dei contatti possono cambiare.

Se un export copre settimane già importate non succede niente di male: le foto già votate vengono saltate.

## Regole

- **Voto**: il modello indica il tipo della scala di Bristol, la dimensione e la presentazione della foto. Il totale lo calcola il programma: forma 50% (il Bristol 4 vale 10), dimensione 25%, presentazione 25%. Ogni foto è valutata 3 volte e si prende la mediana.
- **Una foto al giorno a testa**: conta la prima, le altre non vengono votate.
- **Meme e altre foto**: ignorati.
- **Trucchi**: le foto già viste (anche ricompresse) non valgono. Una scritta nella foto per corrompere il giudice costa -3 punti.
- **Classifica**: media bayesiana (con poche foto pesa di più la media del gruppo). Per entrare in classifica servono almeno 5 foto nel periodo.
- **Finale del mese**: la foto migliore di ognuno sfida tutte le altre, a coppie e in entrambi gli ordini. In caso di parità vince chi ha la foto con il voto più alto.
- **Salute**: se il modello vede qualcosa che merita attenzione (sangue, feci nere o molto chiare) lo scrive **solo nel terminale**, mai nel messaggio per il gruppo. Sta a te dirlo in privato alla persona.
- **Privacy**: le foto non vengono copiate. Fa eccezione la migliore del mese di ognuno, che resta salvata fino alla finale e poi viene cancellata. Nel database restano solo i punteggi e un'impronta (hash) di ogni foto.

## Prima del 1° gennaio: taratura (consigliata)

1. **Foto di riferimento**: scegli 4-6 foto vecchie dalla chat, dalla peggiore alla migliore. Mettile in `anchors/` come `01.jpg`, `02.jpg` e così via, poi crea `anchors/anchors.json` partendo da `anchors.json.example` con i voti che il gruppo ritiene giusti. Il giudice le usa come metro, e così un 7 di marzo vale quanto un 7 di gennaio.
2. **Scelta del modello**: metti 40-60 foto vecchie in una cartella. Se vuoi confrontare il giudice con il gruppo, aggiungi `voti.csv` con le sfide votate dagli amici, una per riga: `foto1.jpg,foto2.jpg,A` (o `B`). Poi lancia:

   ```bash
   npm run calibra -- cartella-foto
   ```

   Per ogni modello (Haiku, Sonnet, Opus) vedi quanto cambia il voto ripetendo la stessa foto (obiettivo sotto 0,5) e quanto la classifica del modello somiglia a quella del gruppo (obiettivo almeno 0,6). Scegli il modello più economico che passa e mettilo in `JUDGE_MODEL`.

## Costi indicativi

Circa 2.500 foto in gara l'anno per 8 persone, 3 valutazioni a foto: con Haiku 5.5 pochi euro l'anno, con Sonnet 5.5 circa 100 €, con Opus 5.5 (quello di default) di più. Divisi in 8, comunque poco.

## Impostazioni (.env)

| Voce | Default | Cosa fa |
|---|---|---|
| `JUDGE_MODEL` | `claude-opus-5-5` | Modello giudice |
| `JUDGE_EFFORT` | `low` | Quanto ragiona prima di votare |
| `JUDGE_SAMPLES` | `3` | Valutazioni per foto |
| `START_DATE` | `2027-01-01` | Le foto prima di questo giorno non contano |
| `DATE_ORDER` | `dmy` | Ordine delle date nella chat (`mdy` se il telefono è in inglese USA) |
| `MIN_POSTS` | `5` | Foto minime per la classifica |
| `BAYES_C` | `5` | Quanto pesa la media del gruppo |
| `DUP_THRESHOLD` | `20` | Sensibilità foto doppie (su 256) |

Altri comandi: `npm run finale -- 2027-01` rifà a mano la finale di un mese.

## In alternativa: bot automatico nel gruppo

`npm run bot` avvia un bot che risponde subito a ogni foto nel gruppo (vedi `src/bot.ts` e le voci "bot" in `.env.example`). Usa una libreria non ufficiale di WhatsApp e va collegato a un numero dedicato, perché quel numero rischia il ban. Il computer deve restare sempre acceso.
