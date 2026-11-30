# Verifica fonti — 22 novembre 2026

Documento storico della verifica iniziale senza credenziali. I successivi controlli autenticati, il catalogo e la copertura attuale dei dungeon sono documentati nella [verifica del 30 novembre](shared-service.md#copertura-verificata-del-catalogo-e-dei-completamenti).

Il controllo è stato eseguito il **22 novembre 2026 (Europe/Rome)**. La data di controllo non va confusa con la data di aggiornamento dichiarata dalla fonte.

Legenda: **verificato** = letto direttamente per Il Magazzino o per il personaggio indicato; **assente** = la fonte ha risposto validamente senza il campo; **non provato** = accesso impedito o credenziali mancanti.

| Fonte e oggetto | Roster | Livello | Classe | Professioni (attuale/massimo) | Secondarie | Equipaggiamento | Dungeon | Data fonte | Esito del controllo |
|---|---|---|---|---|---|---|---|---|---|
| Blizzard, `il-magazzino/roster` | non provato | non provato | non provato | n/a | n/a | n/a | n/a | non disponibile | `404` senza token; credenziali non presenti |
| Blizzard, `wazza-gana` | n/a | non provato | non provato | non provato | non provato | non provato | non provato | non disponibile | profilo e professioni `404` senza token |
| Blizzard, `muriz-zone` | n/a | non provato | non provato | non provato | non provato | non provato | non provato | non disponibile | profilo e professioni `404` senza token |
| AOTC, gilda Il Magazzino | non provato | non provato | non provato | non provato | non provato | non provato | non provato | non disponibile | pagina e `robots.txt` hanno risposto `429`; nessun parsing eseguito |
| AOTC, Wazza Gana | n/a | non provato | non provato | non provato | non provato | non provato | non provato | non disponibile | pagina `429`; nessun parsing eseguito |
| AOTC, Muriz Zone | n/a | non provato | non provato | non provato | non provato | non provato | non provato | non disponibile | pagina `429`; nessun parsing eseguito |

## Cosa è stato stabilito

- Il namespace candidato `profile-forever-eu` e i percorsi realmless sono descritti da verifiche della community, ma al 22 novembre 2026 non risultano ancora documentati ufficialmente da Blizzard per Forever.
- Le richieste anonime ai cinque percorsi candidati hanno risposto `404`. Questo non prova l’assenza dei dati: il test autenticato resta bloccato finché non vengono configurati `BLIZZARD_CLIENT_ID` e `BLIZZARD_CLIENT_SECRET`.
- L’indice pubblico AOTC, osservato tramite motore di ricerca il 22 novembre 2026, descrive per l’armory Forever dati di livello, classe, gilda, equipaggiamento, talenti e achievement. Non è stato possibile confermare i campi sui tre riferimenti specifici.
- Le pagine AOTC hanno limitato l’accesso automatico (`429`) e non è stato possibile verificare condizioni d’uso o `robots.txt`; di conseguenza il progetto non effettua scraping AOTC.
- I termini Blizzard impongono un TTL massimo di 30 giorni per i dati API e l’identificazione chiara di Blizzard come fonte. Lo stato operativo è quindi escluso da Git e potato dal collector.

## Decisione per l’MVP

La sola fonte implementata è la Blizzard Profile API, perché è strutturata, autorizzabile e riproducibile. AOTC resta esclusa finché non sia disponibile una modalità di accesso autorizzata e documentata. Dungeon non viene pubblicato: il collector non deduce completamenti da livello, logout o equipaggiamento.

Riferimenti consultati:

- [Blizzard Developer API Terms of Use](https://www.blizzard.com/en-us/legal/a2989b50-5f16-43b1-abec-2ae17cc09dd6/blizzard-developer-api-terms-of-use)
- [Discussione Blizzard: WoW Forever API, percorsi osservati dalla community](https://us.forums.blizzard.com/en/blizzard/t/wow-forever-api-what-works-so-far-plus-a-ts-client/60334)
- [AOTC WoW Forever Armory](https://www.aotc.gg/forever)

