<div align="center">

<img src="img/logo.png" width="420" alt="Gwent Multiverse logo" />

**Dwa światy. Jedno pole bitwy.**

Darmowa, fanowska gra karciana w przeglądarce, inspirowana Gwintem z *Wiedźmina 3: Dziki Gon*, rozszerzona o *Cyberpunk 2077* (Night City), *Gwiezdne Wojny* i tryb Poker.

<p>
<img alt="Static site" src="https://img.shields.io/badge/site-static%20HTML%2FJS-informational" />
<img alt="No build" src="https://img.shields.io/badge/build-none-brightgreen" />
<img alt="GitHub Pages" src="https://img.shields.io/badge/hosted-GitHub%20Pages-blue" />
</p>

**[▶ Zagraj teraz](https://f4ntis.github.io/gwent-multiverse/)** · [🇬🇧 English](README.md)

<img src="img/board.jpg" width="100%" alt="Plansza Gwent Multiverse" />

</div>

## Funkcje

- **Bez instalacji** — statyczna strona: bez konta, pobierania, instalacji i budowania.
- **Trzy uniwersa** — frakcje Wiedźmina, Night City i Gwiezdnych Wojen, każda z własnymi liderami i zdolnościami.
- **Cztery tryby gry** — Classic, Draft, Poker i Warsztat talii.
- **Przeciwnik AI** — w tym osobne AI do trybu Poker.

## Tryby gry

| Tryb | Opis |
| --- | --- |
| **1 vs 1 Classic** | Wybierz frakcję, dostosuj talię i zagraj trzyrundowy mecz z AI. |
| **Multiverse Draft** | Wybierz pulę (Wiedźmin 3, Wiedźmin 1 · Brothel lub Cyberpunk), wybieraj karty i graj zdraftowaną talią. |
| **Gwint-Poker** | Każdy rząd oceniany jest jak ręka pokerowa (para, strit, kolor z jednej frakcji, full, kareta…). Rundę wygrywa ten, kto weźmie 2 z 3 rzędów. Bez pogody; Czystka niszczy najlepszy układ przeciwnika. |
| **Warsztat talii** | Edycja kart i liderów. Ustawienia zapisują się w przeglądarce. |

## Frakcje

| Uniwersum | Frakcje |
| --- | --- |
| **Wiedźmin 3** | Królestwa Północy, Nilfgaard, Potwory, Scoia'tael, Skellige |
| **Wiedźmin 1** | Brothel (osobna, edytowalna frakcja) |
| **Cyberpunk 2077** | Crew, Edgerunners, Korporacje, Gangi Night City, Legendy i Blackwall |
| **Gwiezdne Wojny** | Własne frakcje, liderzy i karty specjalne |

## Uruchomienie lokalne

```bash
node tools/local_server.js
```

Otwórz `http://localhost:8123/`. Node.js jest potrzebny tylko do lokalnego serwera i testów.

## Testy

```bash
node tools/test_poker_rules.js
node tools/test_nightcity_rules.js
node tools/test_draft_pools.js
node tools/test_brothel_deck.js
```

## Informacje

- Autor: [Szymon Turkiewicz (F4ntis)](https://github.com/F4ntis)
- Wiele efektów dźwiękowych bazuje na pracy [RandomPianist](https://github.com/RandomPianist/gwent-classic-v3.1).
- [`LICENSE`](LICENSE) dotyczy tylko oprogramowania, nie grafik, logo ani muzyki osób trzecich. Zobacz [`docs/ASSET_INVENTORY.md`](docs/ASSET_INVENTORY.md).
- Projekt fanowski, niezwiązany z CD PROJEKT RED ani CD PROJEKT.

---

🌐 [English](README.md) · Polski
