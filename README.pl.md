<div align="center">

<img src="img/logo.png" width="420" alt="Gwent Multiverse logo" />

# Gwent Multiverse

**Dwa światy. Jedno pole bitwy.**

<p>
<img alt="Static site" src="https://img.shields.io/badge/site-static%20HTML%2FJS-informational" />
<img alt="No build" src="https://img.shields.io/badge/build-none-brightgreen" />
<img alt="Hosted on GitHub Pages" src="https://img.shields.io/badge/hosted-GitHub%20Pages-blue" />
<img alt="Fan-made" src="https://img.shields.io/badge/project-fan--made-orange" />
</p>

<p>
<a href="https://f4ntis.github.io/gwent-multiverse/"><b>▶ Zagraj teraz</b></a> ·
<a href="README.md">🇬🇧 English</a>
</p>

<img src="img/board.jpg" width="100%" alt="Plansza Gwent Multiverse" />

</div>

## O projekcie

**Gwent Multiverse** to darmowa, fanowska gra karciana w przeglądarce, inspirowana Gwintem z **Wiedźmina 3: Dziki Gon**, rozszerzona o **Cyberpunk 2077 / Night City**, **Gwiezdne Wojny** oraz nowy tryb **Poker**. Gra działa jako statyczna strona — bez konta, pobierania, instalacji i budowania.

▶ **[Zagraj teraz](https://f4ntis.github.io/gwent-multiverse/)**

## Tryby gry

- **1 vs 1 Classic** — wybierz frakcję, dostosuj talię i zagraj trzyrundowy mecz z AI.
- **Multiverse Draft** — wybierz jedną z puli (Wiedźmin 3, Wiedźmin 1 · Brothel, Cyberpunk), wybieraj karty i graj talią, którą sam zbudowałeś.
- **Gwint-Poker** — tryb showdown: każdy rząd oceniany jest jak ręka pokerowa (para, strit, kolor z jednej frakcji, full, kareta…). Rundę wygrywa ten, kto weźmie 2 z 3 rzędów. Brak pogody, a Czystka niszczy najlepszy układ przeciwnika. W grze jest ściągawka z układami.
- **Warsztat talii** — edycja kart i liderów; ustawienia zapisują się w przeglądarce.

## Frakcje

- **Wiedźmin 3:** Królestwa Północy, Nilfgaard, Potwory, Scoia'tael, Skellige.
- **Wiedźmin 1:** Brothel — osobna, edytowalna frakcja.
- **Cyberpunk 2077:** Crew, Edgerunners, Korporacje, Gangi Night City, Legendy i Blackwall.
- **Gwiezdne Wojny:** własne frakcje, liderzy i karty specjalne.

## Uruchomienie lokalne

```powershell
node tools/local_server.js
```

Następnie otwórz `http://localhost:8123/`. Node.js jest potrzebny tylko do lokalnego serwera i skryptów testowych — opublikowana gra to zwykła statyczna strona.

## Testy

```powershell
node tools/test_poker_rules.js
node tools/test_nightcity_rules.js
node tools/test_draft_pools.js
node tools/test_brothel_deck.js
```

## Informacje

- Autor: [Szymon Turkiewicz (F4ntis)](https://github.com/F4ntis).
- Wiele efektów dźwiękowych pochodzi z pracy [RandomPianist](https://github.com/RandomPianist/gwent-classic-v3.1).
- Licencja dotyczy oprogramowania; nie daje praw do grafik, logo, muzyki ani innych zasobów osób trzecich.
- To projekt fanowski, niezwiązany z CD PROJEKT RED ani CD PROJEKT.

---

<div align="center">

🌐 **Język:** [🇬🇧 English](README.md) · Polski

</div>
