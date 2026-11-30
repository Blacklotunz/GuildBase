# Dungeon e calendario condivisi

La pubblicazione Pages usa `scripts/deploy_pages.cjs` nello stesso workflow Actions: cerca l’artifact della sola esecuzione corrente via REST e pubblica tramite API Pages con OIDC, quindi attende l’esito. Questo evita il problema riprodotto due volte con la ricerca interna ArtifactService di deploy-pages@v4. Non vengono stampati payload con token; artifact mancante, duplicato, scaduto o deployment fallito non viene dichiarato riuscito.

La dashboard resta su https://mbarisione.github.io/GuildBase/. Il servizio separato è https://guildbase-shared-api.onair-9044.chatgpt.site, nel workspace On AIR scelto dall’utente: Worker ESM e D1 gestiti da Sites. `web/service.json` contiene solo l’URL pubblico, mai una credenziale. Il frontend non chiama Blizzard.

## Organizzatore e partecipanti

1. Apri https://guildbase-shared-api.onair-9044.chatgpt.site/organizer e accedi con l’account ChatGPT proprietario del Site. L’API verifica server-side l’identità inserita dalla piattaforma e l’account organizzatore configurato. Le intestazioni false inviate da visitatori anonimi sono state verificate: accesso negato.
2. Crea un partecipante con il suo nickname pubblico e **solo** gli ID dei personaggi confermati. Non si deduce la proprietà dalla preferenza del browser né da `players.json`. Un personaggio può essere associato a un solo partecipante. Il roster attuale è mostrato nella pagina.
3. Il codice privato generato appare solo nella pagina autenticata. Consegnalo privatamente al partecipante, che usa **Calendario → Collega invito**. Il database conserva solo l’hash SHA-256 del codice casuale a 256 bit. Non inserirlo in Git, URL, log o chat.
4. Lo stesso invito funziona su un secondo dispositivo. Il browser lo mantiene in `sessionStorage`, separato da `guildbase.characters.v1` in localStorage. Ricaricare mantiene l’identità; chiudere la sessione o **Scollega invito** può richiedere il codice nuovamente. Se lo storage è bloccato l’identità vale per la visita.
5. Per prenotare o confermare un completamento occorre un personaggio sia selezionato nel browser sia associato all’invito. Il nickname è pubblico; il codice non compare nell’agenda pubblica.
6. Recupero: l’organizzatore seleziona il partecipante e **genera un nuovo invito**. L’identità, le prenotazioni e le associazioni rimangono; il vecchio codice viene revocato per tutti i dispositivi. **Aggiorna associazioni** corregge gli ID; rimuovere un’associazione elimina i relativi posti e conferme. Per un posto sbagliato usa **Libera il posto** con partecipante e orario. Il creatore può anche annullare la proposta dalla dashboard.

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

## Sviluppo e distribuzione

Richiede Node 24 per il DB SQLite locale/test. `node --test tests/dashboard.test.cjs tests/shared.test.mjs` e `python -m unittest discover -s tests -v` verificano collector e transazioni. Con playwright-core disponibile tramite `NODE_PATH`, `node tests/shared-browser.cjs` serve fixture isolate, tre sessioni indipendenti e SQLite reale; non crea partecipanti di produzione. `node tests/browser.cjs` mantiene le regressioni delle sette viste; `LIVE_URL=https://mbarisione.github.io/GuildBase/` verifica il sito pubblicato. `QA_SCREENSHOT_DIR` imposta la cartella screenshot.

Per un API locale: imposta privatamente `GUILDBASE_ORGANIZER_KEY` (almeno 32 caratteri casuali) e avvia `node backend/local-server.mjs`; ascolta solo 127.0.0.1:8787 e salva in `state/shared/shared.sqlite` ignorato da Git. Il CLI `backend/admin.mjs` usa `GUILDBASE_API_URL` e `GUILDBASE_ORGANIZER_KEY` e salva gli inviti solo in `state/private-invites/`, senza stamparli. Il servizio ospitato usa invece l’accesso ChatGPT dell’organizzatore.

Il sorgente Worker è in `backend/`. Il checkout di pubblicazione ignorato è `artifacts/shared-api`; contiene una propria `.openai/hosting.json` con `project_id` `appgprj_6b0dafc8a7788191b685da4630bbeb69`, `d1:"DB"`, `r2:null`. Copia i moduli Worker e `backend/drizzle/` nel checkout, conserva il manifest, esegui `node build.mjs` e pubblica con il workflow Sites supportato. Le migrazioni schema-only sono applicate prima del Worker; non modificare SQL/journal già applicati, aggiungere migrazioni successive. Le variabili ospitate sono `TRUST_SITES_AUTH`, `ORGANIZER_EMAIL` (secret), `ALLOWED_ORIGINS`, `ROSTER_URL`, `CATALOG_URL`. Nessuna chiave D1 va nel frontend.

La dashboard continua a usare GitHub Actions e Pages con cron esistente, state recovery, serializzazione e gestione parziali/outage. Il bundle pubblico contiene solo otto file: HTML, JS, CSS, favicon, `service.json`, `data/site.json`, `data/players.json`, `data/dungeons.json`. `python scripts/validate_site.py` verifica l’allowlist e i percorsi relativi sotto `/GuildBase/`.
