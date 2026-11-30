# Il Magazzino — tracker Forever EU PvP

Pagina mobile-first, collector Python e workflow GitHub Actions per mostrare livello, classe, professioni e cambiamenti recenti della gilda. Il frontend è statico e non richiede login. Nessun dato dimostrativo viene pubblicato nel sito reale.

## Configurazione

Per Dungeon, Calendario, inviti, recupero e gestione del servizio personale: [guida al servizio condiviso](docs/shared-service.md). Il frontend è consultabile senza login; le operazioni condivise richiedono un invito personale.

Richiede Python 3.11+ e un client Blizzard registrato. Imposta le credenziali solo nell’ambiente locale o nei GitHub Secrets:

```powershell
$env:BLIZZARD_CLIENT_ID = "..."
$env:BLIZZARD_CLIENT_SECRET = "..."
```

Non inserire mai token nel repository, nei log o nel frontend. I percorsi Forever sono ancora non documentati ufficialmente; la [verifica delle fonti](docs/source-verification.md) distingue i controlli reali da quelli bloccati.

## Primo avvio

```powershell
python -m collector.collect
python scripts/build.py
python -m http.server 8080 --directory dist
```

Apri `http://localhost:8080`. Alla prima scansione valida compare subito il roster e non viene creato alcun evento. Gli eventi nascono solo dal confronto con una scansione successiva.

## Test

```powershell
python -m unittest discover -s tests -v
node --test tests/dashboard.test.cjs
```

La suite copre: prima scansione, aumento di livello e professione, scansione identica, errore parziale e fonte irraggiungibile. I fixture sono sintetici e rimangono dentro `tests/`.

## Bacheca e professioni

### Sette viste

- **Home**: principale scelto esplicitamente e incrementi odierni dei soli personaggi selezionati. Nessuna attività viene inventata quando manca lo storico.
- **I miei personaggi**: selezione multipla, modifica del principale e dettagli di primarie, secondarie ed equipaggiamento. La preferenza v2 mantiene la chiave locale precedente e migra le selezioni v1, inclusi ID numerici.
- **Novità della gilda**: incrementi osservati dell’intera gilda, dal più recente, con giorni precedenti inclusi nello storico disponibile.
- **Panoramica gilda**: gruppi condivisi con principale e alt espandibili; tutti gli altri restano in “Personaggi da associare”.
- **Professioni**: punteggi dell’intera gilda, primi a pari merito e classifiche espandibili.
- **Dungeon**: catalogo Forever con fonti, consigli per il principale, evidenze automatiche di boss e conferme manuali condivise e correggibili.
- **Calendario**: agenda condivisa delle prossime quattro settimane in Europe/Rome, con un gruppo da cinque per orario e posti atomici per ruolo.

La navigazione usa hash relativi (ad esempio `/GuildBase/#guild`), supporta tastiera e indietro/avanti e non esegue nuove richieste Blizzard. Il build aggiunge una versione agli URL CSS/JS per ridurre incompatibilità tra file memorizzati nel browser e HTML aggiornato.

### Associazioni condivise

`players.json` è una configurazione condivisa, separata dal localStorage. Inizialmente `players` è vuoto: non sono state dedotte associazioni personali. Aggiungi solo gruppi confermati, usando questo schema (i valori sono segnaposto):

```json
{
  "version": 1,
  "players": [{
    "id": "identificatore-giocatore",
    "nickname": "Nickname confermato",
    "character_ids": ["ID_PRINCIPALE", "ID_ALT"],
    "main_character_id": "ID_PRINCIPALE"
  }]
}
```

Il build verifica ID giocatore unici, un solo gruppo per personaggio e appartenenza del principale al gruppo. Copia la configurazione in `dist/data/players.json`. Se un personaggio lascia il roster, non viene inventato un sostituto del principale condiviso. Gli ID configurati non cambiano le osservazioni Blizzard.

L’interfaccia resta italiana; il collector richiede i dati di gioco con locale `en_US`. Professioni e classi vengono normalizzate per ID anche per osservazioni storiche localizzate. I vecchi nomi di oggetti non traducibili senza un nuovo recupero sono mostrati con il loro ID originale (`Item #…`); i nuovi cambi mostrano i nomi inglesi recuperati dalla fonte.

“Cosa è cambiato oggi” filtra gli incrementi osservati per il giorno di Europe/Rome, inclusa l’ora legale. Le variazioni confrontano osservazioni valide successive, anche attraverso mezzanotte o errori intermedi. La prima osservazione è una baseline. Le professioni secondarie sono incluse e il confronto avviene per ID, non per nome tradotto. Non vengono inventati orari di gioco.

“I miei personaggi” salva gli ID scelti soltanto nel localStorage del browser. È possibile scegliere più personaggi, modificare o rimandare la selezione. Il livello più alto è solo un suggerimento iniziale: puoi scegliere esplicitamente un altro principale. A parità di livello il suggerimento si ordina per nome, poi ID. Non è una verifica di proprietà né un collegamento tra account.

La scheda “Professioni” usa soltanto il JSON già caricato e include tutta la gilda: primarie, secondarie, tutti i primi a pari merito e classifiche per punteggio attuale. Valori sconosciuti e zero restano distinti; le osservazioni conservate o più vecchie di sei ore sono segnalate come non aggiornate. I personaggi senza dati disponibili non sono dichiarati privi di professioni.

Verifica browser: installa `playwright-core` in un ambiente di test, rendilo disponibile tramite `NODE_PATH` ed esegui `node tests/browser.cjs`. Usa Microsoft Edge già installato (o `EDGE_EXECUTABLE`) e il build sotto `/GuildBase/`, con fixture serviti solo su loopback. Controlla onboarding, scelta del principale, modifica/reload, tastiera, cinque viste, dettagli, classifiche, raggruppamenti e layout a 320, 390 e 1440 px. Usa `LIVE_URL=https://mbarisione.github.io/GuildBase/` per ripetere il percorso principale contro la pubblicazione reale; `QA_SCREENSHOT_DIR` sceglie la cartella degli screenshot. Fixture di attività e associazioni rimangono nei test e non vengono pubblicati.

## Aggiornamento e pubblicazione

Il workflow `.github/workflows/update.yml` parte manualmente oppure al minuto 17 ogni tre ore. Se questo progetto viene mantenuto come repository autonomo, abilita GitHub Pages con sorgente **GitHub Actions** e crea i secret `BLIZZARD_CLIENT_ID` e `BLIZZARD_CLIENT_SECRET`.

Lo stato necessario al confronto vive nell’artifact Actions `guildbase-state`, escluso da Git. Ogni esecuzione ripristina lo stato precedente, salva una nuova copia ed elimina le copie precedenti dopo il salvataggio. L’artifact scade dopo 7 giorni anche se il workflow si ferma: un’interruzione più lunga richiede una nuova baseline. Per lasciare spazio alla scadenza dello storage, il percorso cloud elimina osservazioni dopo 23 giorni (23 + 7 = massimo 30). Professioni ed equipaggiamento scadono secondo la propria data, anche se il roster continua ad aggiornarsi. Le copie pubblicabili hanno retention di un giorno.

Le scansioni parziali con roster utilizzabile vengono pubblicate. Autenticazione fallita, sorgente irraggiungibile o output non valido mantengono online l’ultima versione; stato e diagnostica delle richieste restano nell’artifact. Nessun corpo di risposta, header di autorizzazione o token entra nella diagnostica. Un gruppo concurrency unico serializza raccolta, salvataggio e pubblicazione. Solo il ramo predefinito può eseguire questo flusso.

Il bundle pubblico è verificato con `python scripts/validate_site.py`: contiene HTML/CSS/JS, favicon, `service.json` e i tre JSON di roster, associazioni e catalogo. I percorsi relativi funzionano anche sotto `/GuildBase/`. Il JSON non include stato operativo e diagnostica privata. I valori validi conservati mantengono la data originaria.

### Attivazione GitHub Pages

1. Scegli proprietario e visibilità del repository prima della creazione. GitHub Pages da repository privati dipende dal piano dell’account; il sito pubblicato può essere pubblico anche con sorgenti private.
2. Pubblica solo il codice: `state/`, `dist/` e credenziali sono ignorati. In Settings → Pages scegli **GitHub Actions**.
3. In Settings → Secrets and variables → Actions crea `BLIZZARD_CLIENT_ID` e `BLIZZARD_CLIENT_SECRET` (URL: `https://github.com/OWNER/REPO/settings/secrets/actions`).
4. In Actions → Aggiorna tracker esegui **Run workflow** sul ramo predefinito. Verifica artifact di stato, deploy riuscito e URL restituito dal job. Una seconda esecuzione verifica ripristino e confronto; poi controlla una vera esecuzione pianificata.

Le schedulazioni GitHub possono subire ritardi; nei repository pubblici inattivi GitHub può disabilitarle. Controlla gli avvisi Actions. Se nessuna pubblicazione riesce per 30 giorni, rimuovi temporaneamente il sito da Settings → Pages: Pages non applica automaticamente il TTL ai file già pubblicati. La retention degli artifact non elimina il sito online. In caso di richiesta di cancellazione, rimuovi il personaggio dalla raccolta prima di rilanciare, elimina gli artifact di stato e quelli Pages precedenti e ripubblica; se necessario disattiva Pages fino al completamento.

Il backend personale usa Cloudflare Workers e D1. La procedura di attivazione e trasferimento dei dati è nella [guida al servizio condiviso](docs/shared-service.md).

Per modificare frequenza, gilda, locale o retention aggiorna `config.json`; per cambiare la cadenza aggiorna anche il cron del workflow.

## Limiti attuali

- Senza credenziali Blizzard il sito resta deliberatamente vuoto e dichiara il blocco: non inventa i 13 membri.
- AOTC non viene interrogato dal collector perché i controlli diretti hanno ricevuto `429` e non è stato possibile verificare un accesso automatizzato consentito.
- Le statistiche dei boss sono evidenze, non certificazioni di un percorso completo. Le conferme manuali sono separate e dichiarate come tali.
- Il primo evento reale richiede due scansioni valide e omogenee.


## Accesso Battle.net

[Guida account](docs/battlenet-accounts.md): login sul Worker personale, propriet? Forever EU verificata e principale/preferenze sincronizzati. Nessun organizzatore: chi propone per primo sceglie il dungeon; ogni account pu? pubblicare sei proposte in una finestra mobile di 14 giorni, incluse quelle annullate.
