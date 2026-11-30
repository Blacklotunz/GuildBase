# Dungeon e calendario condivisi

API personale verificata: https://guildbase-api.personal-migration.workers.dev · organizzatore: https://guildbase-api.personal-migration.workers.dev/organizer. L'account personale è stato verificato tramite login interattivo Wrangler e `whoami`; account ID e database ID restano solo nella configurazione locale ignorata. Il Worker usa il cron `31 */3 * * *` per la pulizia.

Collaudo migrazione: 25 test Python e 24 JavaScript, build frontend/Worker e browser a 320/390/1440 px. La suite `tests/shared-browser.cjs` è stata eseguita anche contro un Worker e D1 temporanei separati con soli fixture: organizer, inviti, associazioni, recupero/revoca, tre sessioni, gruppi condivisi, proposte concorrenti, ruoli, riconferma, annullamento, conferme manuali e guasti simulati. Il runner `scripts/test_isolated_cloud.py` rifiuta il database di produzione e usa una chiave di test effimera mai stampata o salvata. Il test di produzione `tests/personal-organizer-browser.cjs` è in sola lettura: l'utente inserisce la chiave nella finestra browser, senza renderla disponibile al processo di test; verifica login, reload/logout e rifiuto di chiavi errate e header contraffatti.

La pubblicazione Pages usa `scripts/deploy_pages.cjs` nello stesso workflow Actions: cerca l’artifact della sola esecuzione corrente via REST e pubblica tramite API Pages con OIDC, quindi attende l’esito. Questo evita il problema riprodotto due volte con la ricerca interna ArtifactService di deploy-pages@v4. Non vengono stampati payload con token; artifact mancante, duplicato, scaduto o deployment fallito non viene dichiarato riuscito.

La dashboard resta su https://mbarisione.github.io/GuildBase/. Il backend usa un Worker Cloudflare e D1 nell’account personale del proprietario. `web/service.json` contiene il nuovo URL pubblico, mai una credenziale. Finché `api_url` è `null`, calendario e conferme condivise sono indisponibili; roster, professioni e catalogo restano consultabili. Il frontend non chiama Blizzard.

## Organizzatore e partecipanti

1. Apri `/organizer` sul Worker personale e inserisci la chiave privata organizzatore configurata come secret `ORGANIZER_KEY`. La chiave resta soltanto nella memoria della pagina e viene inviata tramite header Authorization su HTTPS. Ricaricare la pagina o premere **Esci** richiede di inserirla nuovamente.
2. Crea un partecipante con nickname e solo gli ID dei personaggi confermati. Le preferenze del browser e `players.json` non attribuiscono proprietà. Un personaggio può essere associato a un solo partecipante.
3. Consegna privatamente il codice generato al partecipante, che usa **Calendario → Collega invito**. Il database conserva soltanto l’hash del codice. Non inserire codici in Git, URL, log o chat.
4. Lo stesso invito funziona su un secondo dispositivo. Il browser lo conserva in sessionStorage, separato dalle preferenze in localStorage. Perdi l’accesso alla chiusura della sessione o con **Scollega invito**; puoi riutilizzare il codice se ancora valido.
5. Per prenotare o confermare un completamento, il personaggio deve essere selezionato nel browser e associato all’invito.
6. L’organizzatore può ruotare il codice, correggere associazioni e liberare prenotazioni. La rotazione revoca il vecchio codice e mantiene identità e prenotazioni. Rimuovere un’associazione elimina le sue prenotazioni e conferme manuali.

## Consistenza e conservazione

Un gruppo per slot, un posto per partecipante (anche con alt) e un personaggio per posto sono vincoli SQLite. I cinque posti sono una vista immutabile: Tank, Healer, tre DPS. Asserzioni e mutazioni eseguite nello stesso `DB.batch()` sono atomiche; nessuna scrittura dipende soltanto dalla disponibilità mostrata nel browser. `request_id` e digest del comando rendono idempotente un reinvio, anche simultaneo. Cambiare personaggio/ruolo non libera il vecchio posto se il nuovo è occupato. Una revisione del dungeon invalida le conferme precedenti; prenotare nuovamente riconferma la revisione attuale. Nessuna durata garantita è assegnata alle partenze.

Gli slot sono generati per i prossimi 28 giorni locali in Europe/Rome, con conversione DST tramite Intl. Gruppi passati non modificabili; gruppi, conferme manuali, audit e comandi scadono dopo 30 giorni. La pulizia avviene ad ogni richiesta e nel workflow ogni tre ore **prima** della raccolta Blizzard, anche se quest’ultima fallisce. `POST /maintenance` può soltanto eliminare dati già scaduti, come `GET /agenda`: non richiede una chiave privilegiata. Identità e associazioni esplicite rimangono fino alla revoca dell’organizzatore; non contengono osservazioni Blizzard. Non ci sono copie D1 in artifact GitHub. La retention originale delle osservazioni Blizzard rimane in vigore, incluso `freshness.dungeons` separato.

## Copertura verificata del catalogo e dei completamenti

`dungeons.json` conserva ID originali di statistiche/criteri, fonti e data di verifica. Nove nuovi dungeon hanno fascia consigliata e dimensione da cinque confermate dalla [panoramica Blizzard del 20 ottobre 2026](https://worldofwarcraft.blizzard.com/en-us/news/24301455/). I dungeon/ali di ritorno sono attestati dalle definizioni Spelunker o statistiche; le loro fasce e dimensioni Forever non verificate rimangono sconosciute. Nessuna fascia Classic viene importata. Le proposte di gruppo sono limitate ai dungeon verificati da cinque; le conferme manuali sono disponibili per tutto il catalogo.

Probe autenticati en_US, namespace `profile-forever-eu`, run [46469560632](https://github.com/mbarisione/GuildBase/actions/runs/46469560632) e [46470050574](https://github.com/mbarisione/GuildBase/actions/runs/46470050574), 30 novembre 2026:

| Percorso dopo `/profile/wow/character/{slug}` | Wazza Gana e Muriz Zone | Significato |
|---|---|---|
| `/encounters` | 200 con link | Nessuna prova di completamento |
| `/encounters/dungeons` | 200, solo self-link | Nessun record di completamento esposto |
| `/achievements` | 200 con Spelunker | Definizioni 62031/62032/62033: `is_account_wide:true`; non attribuibili al personaggio. Un criterio combina Ragefire Chasm e Hall of Thanes |
| `/statistics` | 200, statistiche combattimento | Non sono i completamenti |
| `/achievements/statistics` | 200, contatori boss | Evidenze automatiche limitate a ID e nomi verificati; non attestano il percorso completo |

Moon Nez: 404 su tutti questi percorsi, diagnostica conservata. `/data/wow/journal-instance/index` static-forever-eu: 200 con solo self-link. Nessuna run nota fornita da un giocatore è stata verificata indipendentemente: non dichiarare completamenti individuali automatici certi. Le risposte raw dei probe scadono nell’artifact dopo un giorno; questa tabella conserva solo esiti e copertura.

Il collector ordinario legge solo `/achievements/statistics`, verifica l’ID personaggio e salva un sottoinsieme dei contatori mappati con `observed_at` e `source_updated_at` distinti. Un valore zero non produce evidenza positiva. Una risposta vuota valida è distinta da richiesta fallita o campi assenti. Un errore conserva l’osservazione e la sua data originale; il dettaglio mostra la freschezza. I profili sotto livello 10 restano indisponibilità attese e vengono ritentati. Non si leggono achievement account-wide come completamenti personali e non si deduce nulla dagli oggetti equipaggiati.

## Sviluppo e distribuzione personale

Richiede Node 24 per test SQLite e Python 3.11+. Esegui `python -m unittest discover -s tests -v` e `node --test tests/dashboard.test.cjs tests/shared.test.mjs tests/pages.test.cjs` dalla radice.

Il server locale usa `GUILDBASE_ORGANIZER_KEY` (almeno 32 caratteri casuali), `node backend/local-server.mjs` e SQLite in `state/shared/shared.sqlite`, ignorato da Git. Il CLI `backend/admin.mjs` usa `GUILDBASE_API_URL` e la stessa chiave e scrive gli inviti soltanto in `state/private-invites/`.

### Attivazione nell’account personale

1. Crea un account personale su https://dash.cloudflare.com/ con email, recupero e fatturazione personali. Dal checkout locale esegui `npx wrangler@4 login` e `npx wrangler@4 whoami`. Controlla esplicitamente l’account selezionato; in presenza di più account imposta `CLOUDFLARE_ACCOUNT_ID` al tuo ID personale.
2. Copia `backend/wrangler.example.toml` in `backend/wrangler.toml` (ignorato da Git). Dalla radice esegui `npx wrangler@4 d1 create guildbase`. Riporta l’ID restituito nel campo `database_id` della configurazione. Il UUID tutto zero è un segnaposto.
3. Prima di inizializzare il database, verifica se esistono dati da trasferire dal servizio precedente. Segui la sezione successiva se ne esistono. Per un database nuovo e vuoto esegui `npx wrangler@4 d1 migrations apply guildbase --remote --config backend/wrangler.toml`.
4. Genera e conserva in un password manager una chiave casuale di almeno 32 caratteri. Configurala con `npx wrangler@4 secret put ORGANIZER_KEY --config backend/wrangler.toml` usando il prompt interattivo. Non inserirla nel file TOML, nei comandi Git o nel frontend.
   Su Windows, se non usi un password manager, `scripts/organizer-key.ps1` genera una chiave a 256 bit, salva una copia cifrata DPAPI in `%LOCALAPPDATA%/GuildBase/organizer-key.xml` e la copia negli appunti senza stamparla. Eseguilo in un'altra finestra PowerShell e incolla nel prompt Wrangler. Eseguirlo di nuovo copia la stessa chiave per `/organizer`; `-ClearClipboard` svuota gli appunti. La copia cifrata richiede lo stesso account Windows sullo stesso computer: non è un backup portabile.
5. Esegui `npx wrangler@4 deploy --config backend/wrangler.toml`. L’entrypoint è direttamente `backend/worker.mjs`; il build opzionale `backend/build.mjs` produce un bundle ESM autonomo.
6. Verifica `/agenda` e `/organizer` sul workers.dev URL restituito. Prova accesso organizzatore, creazione di un invito e prenotazione da un secondo browser. Una richiesta amministrativa senza chiave deve fallire anche se contiene intestazioni di identità fornite dal client.
7. Sostituisci `api_url: null` in `web/service.json` con il workers.dev URL verificato. Mantieni `ALLOWED_ORIGINS` impostato a `https://mbarisione.github.io`, senza path. Esegui build e test, poi pubblica tramite il workflow GitHub esistente. Verifica calendario e conferme sul sito pubblico.
8. Il Worker ha un proprio cron di pulizia. La manutenzione aggiuntiva GitHub è best-effort: un backend indisponibile non blocca la raccolta Blizzard.

### Trasferimento e dismissione del servizio precedente

Il vecchio ambiente aziendale resta separato da questo ramo di migrazione. Cambiare il codice GitHub non trasferisce o elimina il vecchio database.

- Prima del passaggio verifica la presenza di partecipanti, associazioni, gruppi, prenotazioni e conferme. Se ci sono dati reali, sospendi temporaneamente le scritture del vecchio servizio e usa gli strumenti amministrativi del suo hosting per un export SQLite/SQL completo. Conserva la copia solo in una cartella privata esclusa da Git. Non pubblicare hash dei codici, audit o dump nel repository o nel bundle.
- Importa la copia in un D1 personale vuoto preservando schema, ID e hash dei codici. Non applicare nuovamente la migrazione iniziale a uno schema già importato. Registra/verifica la baseline delle migrazioni prima di introdurre successive modifiche allo schema. Confronta conteggi e associazioni e prova almeno un invito esistente e le prenotazioni.
- Se il database precedente è vuoto, documenta questa verifica e inizializza normalmente il database personale.
- Dopo il collaudo e il cambio dell’URL pubblico, disattiva il vecchio Worker, elimina database e segreti aziendali e rimuovi le precedenti anteprime del progetto. Queste operazioni richiedono l’accesso al vecchio hosting e non sono eseguite dal deploy Cloudflare.
- Verifica del 30 novembre 2026: il database precedente era vuoto in tutte le otto tabelle (`participants`, `participant_characters`, `groups`, `reservations`, `completions`, `commands`, `audit`, `_checks`), con paginazione conclusa e nessun valore troncato. Non è stato creato alcun export. Ricontrollare prima del cambio definitivo; non eliminare risorse contenenti nuovi dati non trasferiti.
- Elimina gli export temporanei dopo la verifica. I vecchi riferimenti possono restare nella cronologia Git, ma il ramo attivo non deve più contattare endpoint aziendali.

Riferimenti ufficiali: https://developers.cloudflare.com/workers/wrangler/configuration/ e https://developers.cloudflare.com/d1/wrangler-commands/.
