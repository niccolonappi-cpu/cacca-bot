# cacca-bot

Classifica delle cacche del gruppo WhatsApp: un modello di intelligenza artificiale vota ogni foto, il programma tiene la classifica del mese e dell'anno e a inizio mese fa la finale tutti contro tutti.

Nel gruppo non entra nessun bot. Una volta a settimana esporti la chat dal telefono, lanci un comando sul computer e incolli nel gruppo il messaggio che ti prepara.

È **gratis**: il giudice è un modello che gira sul tuo computer con Ollama, e le foto non escono mai dal PC.

## Cosa serve

Un PC o un Mac con almeno 8 GB di RAM. Non deve restare acceso: serve solo quando aggiorni la classifica. Senza scheda video il voto è lento (anche un minuto a foto), ma basta lanciarlo e fare altro.

## Installazione (una volta sola)

**Su Windows, la via facile**: installa Node.js (nodejs.org, versione LTS) e Ollama (ollama.com), scarica questo progetto da GitHub con *Code > Download ZIP*, estrai la cartella e fai **doppio clic su `installa.bat`**. Fa tutto da solo: librerie, file delle impostazioni e download del giudice.

Su Mac, o se preferisci farlo a mano:

1. Installa **Node.js** (versione LTS) da nodejs.org.
2. Installa **Ollama** da ollama.com e aprilo.
3. Nel Terminale (Mac) o nel Prompt dei comandi (Windows) scarica il modello giudice (circa 3 GB, una volta sola):

   ```bash
   ollama pull gemma3:4b
   ```

   Con 16 GB di RAM o più puoi usare un modello più bravo, per esempio `qwen2.5vl:7b`: scaricalo con `ollama pull` e scrivilo in `JUDGE_MODEL` nel file `.env`. Se un nome non si trova più, scegli un modello con la voce "vision" su ollama.com.
4. Su GitHub premi *Code > Download ZIP* ed estrai la cartella. Nel Terminale scrivi `cd `, trascinaci dentro la cartella e premi Invio, poi:

   ```bash
   npm install
   ```

5. Copia `.env.example` in un nuovo file `.env` (Mac: `cp .env.example .env`, Windows: `copy .env.example .env`). Va bene così com'è: lo modifichi solo per cambiare le impostazioni qui sotto.

## Ogni settimana

1. **Sul telefono**, nella chat del gruppo:
   - **iPhone**: tocca il nome del gruppo > *Esporta chat* > *Allega media*, poi mandalo al computer (AirDrop, mail, Drive).
   - **Android**: ⋮ > *Altro* > *Esporta chat* > *Includi file multimediali*, poi mandalo al computer.
2. **Sul computer**, con Ollama aperto:
   - **Windows**: trascina lo zip sopra **`importa.bat`**.
   - **Mac** (o a mano), dentro la cartella del progetto: `npm run importa -- "percorso/del/file.zip"` (puoi trascinare il file nel Terminale dopo `--`).

   Vota solo le foto nuove e ti dice quante ne mancano e quanto ci vorrà.
3. Alla fine:
   - il **messaggio per il gruppo è già copiato**: apri WhatsApp e incolla. Ci sono le migliori della settimana, i premi, la classifica del mese e dell'anno e la finale quando un mese è finito. È salvato anche in `data/da-incollare.txt`;
   - c'è l'**immagine della classifica** con il podio, in `data/classifica.png`, da mandare nel gruppo come foto. Su Windows si apre da sola la cartella con l'immagine già selezionata.

Per vedere la classifica senza importare niente: doppio clic su `classifica.bat`, oppure `npm run classifica`.

Esporta sempre dallo **stesso telefono**: i giocatori sono riconosciuti dal nome con cui compaiono nella chat, e su un altro telefono i nomi dei contatti possono cambiare.

Se un export copre settimane già importate non succede niente di male: le foto già votate vengono saltate.

## Regole

- **Voto**: il modello indica il tipo della scala di Bristol, la dimensione e la presentazione della foto. Il totale lo calcola il programma: forma 50% (il Bristol 4 vale 10), dimensione 25%, presentazione 25%.
- **Una foto al giorno a testa**: conta la prima, le altre non vengono votate.
- **Meme e altre foto**: ignorati.
- **Trucchi**: le foto già viste (anche ricompresse) non valgono. Una scritta nella foto per corrompere il giudice costa -3 punti.
- **Classifica**: media bayesiana (con poche foto pesa di più la media del gruppo). Per entrare in classifica servono almeno 5 foto nel periodo.
- **Premi della settimana** (se hanno partecipato almeno 3 persone): il Colosso (la più grossa), il Fotografo (la foto più bella), il Cecchino (più Bristol 4), lo Stakanovista (più foto in gara), la Serie in corso (giorni di fila) e il Cucchiaio di legno (il voto più basso).
- **Finale del mese**: la foto migliore di ognuno sfida tutte le altre, a coppie e in entrambi gli ordini. In caso di parità vince chi ha la foto con il voto più alto.
- **Salute**: se il modello vede qualcosa che merita attenzione (sangue, feci nere o molto chiare) lo scrive **solo nel terminale**, mai nel messaggio per il gruppo. Sta a te dirlo in privato alla persona.
- **Privacy**: le foto restano sul tuo computer e non vengono copiate. Fa eccezione la migliore del mese di ognuno, che resta salvata fino alla finale e poi viene cancellata. Nel database restano solo i punteggi e un'impronta (hash) di ogni foto.

## Prima del 1° gennaio: taratura (consigliata)

1. **Foto di riferimento**: scegli 4-6 foto vecchie dalla chat, dalla peggiore alla migliore. Mettile in `anchors/` come `01.jpg`, `02.jpg` e così via, poi crea `anchors/anchors.json` partendo da `anchors.json.example` con i voti che il gruppo ritiene giusti. Il giudice le usa come metro, e così un 7 di marzo vale quanto un 7 di gennaio.
2. **Scelta del modello**: metti 40-60 foto vecchie in una cartella. Se vuoi confrontare il giudice con il gruppo, aggiungi `voti.csv` con le sfide votate dagli amici, una per riga: `foto1.jpg,foto2.jpg,A` (o `B`). Poi lancia, anche con più modelli scaricati:

   ```bash
   npm run calibra -- cartella-foto gemma3:4b qwen2.5vl:7b
   ```

   Per ogni modello vedi quanto la sua classifica somiglia a quella del gruppo (obiettivo almeno 0,6). Tieni quello che va meglio e scrivilo in `JUDGE_MODEL`.

## Impostazioni (.env)

| Voce | Default | Cosa fa |
|---|---|---|
| `JUDGE_MODEL` | `gemma3:4b` | Modello giudice |
| `START_DATE` | `2027-01-01` | Le foto prima di questo giorno non contano |
| `DATE_ORDER` | `dmy` | Ordine delle date nella chat (`mdy` se il telefono è in inglese USA) |
| `MIN_POSTS` | `5` | Foto minime per la classifica |
| `BAYES_C` | `5` | Quanto pesa la media del gruppo |
| `DUP_THRESHOLD` | `20` | Sensibilità foto doppie (su 256) |

Altri comandi:
- `npm run classifica` stampa la classifica del mese e dell'anno corrente senza dover importare una chat (`npm run classifica -- 2027-01` o `npm run classifica -- 2027` per un periodo specifico).
- `npm run esporta` salva tutti i voti in `data/classifica.csv` (o in un percorso a scelta: `npm run esporta -- backup.csv`).
- `npm run finale -- 2027-01` rifà a mano la finale di un mese.
- `npm run check` e `npm test` controllano tipi e test automatici (per chi modifica il codice).

## In alternativa: giudice Claude (a pagamento)

Vota meglio, ma costa. Crea una chiave su console.anthropic.com e nel file `.env` metti `JUDGE_PROVIDER=anthropic` e la chiave in `ANTHROPIC_API_KEY=`. Il modello di default diventa `claude-opus-5-5`, e ogni foto è valutata 3 volte prendendo la mediana. Con circa 2.500 foto l'anno si spendono pochi euro con `claude-haiku-5-5`, circa 100 € con `claude-sonnet-5-5` e di più con Opus.

## In alternativa: bot automatico nel gruppo

`npm run bot` avvia un bot che risponde subito a ogni foto nel gruppo (vedi `src/bot.ts` e le voci "bot" in `.env.example`). Usa una libreria non ufficiale di WhatsApp e va collegato a un numero dedicato, perché quel numero rischia il ban. Il computer deve restare sempre acceso.
