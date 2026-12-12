<div align="center">

<img src="img/logo.png" width="420" alt="Logo Gwent Multiverse" />

### Wiele uniwersów. Jedno pole bitwy.

Darmowa, fanowska gra karciana w przeglądarce inspirowana Gwintem z gry *Wiedźmin 3: Dziki Gon*, rozszerzona o uniwersum *Cyberpunk 2077* (Night City), *Gwiezdne Wojny*, kolejne światy oraz tryb Poker.

<p>
  <a href="https://f4ntis.github.io/gwent-multiverse/">
    <img alt="Zagraj teraz" src="https://img.shields.io/badge/▶_ZAGRAJ_TERAZ-WERSJA_LIVE-FFB300?style=for-the-badge" />
  </a>
  <a href="README.md">
    <img alt="English version" src="https://img.shields.io/badge/🇬🇧_ENGLISH-VERSION-1a1a1a?style=for-the-badge" />
  </a>
</p>

<p>
  <img alt="Technologie: HTML/CSS/JS" src="https://img.shields.io/badge/technologie-HTML5%20%7C%20CSS3%20%7C%20Vanilla%20JS-2b3137?style=flat-square" />
  <img alt="Budowanie: Brak" src="https://img.shields.io/badge/build-bez%20instalacji%20%2F%20static-2ea44f?style=flat-square" />
  <img alt="Hosting: GitHub Pages" src="https://img.shields.io/badge/hosting-GitHub%20Pages-0969da?style=flat-square" />
  <img alt="Licencja" src="https://img.shields.io/badge/licencja-tylko%20kod-lightgrey?style=flat-square" />
</p>

<p>
  <a href="#-główne-funkcje">Funkcje</a> •
  <a href="#-tryby-gry">Tryby gry</a> •
  <a href="#-uniwersa-i-frakcje">Uniwersa i frakcje</a> •
  <a href="#-uruchomienie-lokalne">Uruchomienie lokalne</a> •
  <a href="#-testy">Testy</a> •
  <a href="#-informacje-i-licencje">Informacje</a>
</p>

<br />

<img src="img/board.jpg" width="100%" alt="Plansza gry Gwent Multiverse" />

</div>

---

## ✨ Główne funkcje

- **Bez instalacji i konfiguracji** — w pełni statyczna aplikacja webowa hostowana na GitHub Pages. Działa bezpośrednio w przeglądarce bez zakładania konta i pobierania plików.
- **Rozrastające się multiwersum** — starcia talii z *Wiedźmina*, *Cyberpunka 2077*, *Gwiezdnych Wojen* oraz kolejnych dodawanych uniwersów — każde z unikalnymi dowódcami, synergiami i zdolnościami specjalnymi.
- **Cztery tryby rozgrywki** — klasyczne mecze do dwóch wygranych rund, tryb Draft, wariant pokerowy oraz edytor kart i liderów.
- **Dedykowane AI** — rozgrywka solo przeciwko sztucznej inteligencji, w tym osobny algorytm zaprojektowany specjalnie pod ocenę układów w trybie *Gwint-Poker*.
- **Zapis w przeglądarce** — modyfikacje statystyk kart i liderów w *Warsztacie talii* zapisują się automatycznie lokalnie w przeglądarce.

---

## 🎮 Tryby gry

| Tryb | Zasady i przebieg rozgrywki |
| :--- | :--- |
| **1 vs 1 Classic** | Wybierz frakcję, dostosuj swoją talię i rozegraj klasyczny trzyrundowy mecz przeciwko AI. |
| **Multiverse Draft** | Wybierz jedną z pul kart (*Wiedźmin 3*, *Wiedźmin 1 · Brothel* lub *Cyberpunk*), skompletuj talię w trakcie draftu i zagraj nią mecz. |
| **Gwint-Poker** | Każdy rząd na planszy oceniany jest jak układ pokerowy. Wygrywa gracz, który zdobędzie **2 z 3 rzędów** w rundzie. Karty pogody są wyłączone, a *Czystka* niszczy najsilniejszy układ przeciwnika. |
| **Warsztat talii** | Edytuj parametry kart i liderów, aby testować własny balans i kombinacje. Ustawienia zapisują się w przeglądarce. |

<details>
<summary><strong>🃏 Szczegóły punktacji w trybie Gwint-Poker</strong></summary>

<br />

W trybie **Gwint-Poker** standardowe sumowanie punktów siły zastąpiono hierarchią układów pokerowych:
- **Dostępne układy:** para, strit, kolor (karty należące do jednej frakcji), full, kareta oraz inne klasyczne kombinacje.
- **Rozstrzyganie rundy:** każdy z trzech rzędów porównywany jest osobno z odpowiadającym mu rzędem przeciwnika — przejęcie minimum 2 rzędów daje zwycięstwo w rundzie.
- **Zmiany w kartach specjalnych:** efekty pogodowe nie występują, natomiast **Czystka (Scorch)** eliminuje najsilniejszy układ pokerowy na polu przeciwnika.

</details>

---

## 🌌 Uniwersa i frakcje

| Uniwersum | Dostępne frakcje i zawartość |
| :--- | :--- |
| **Wiedźmin 3** | Królestwa Północy, Nilfgaard, Potwory, Scoia'tael, Skellige |
| **Wiedźmin 1** | Brothel *(osobna, w pełni edytowalna frakcja)* |
| **Cyberpunk 2077** | Crew, Edgerunners, Korporacje, Gangi Night City, Legendy i Blackwall |
| **Gwiezdne Wojny** | Własne frakcje, liderzy oraz dedykowane karty specjalne |
| *Kolejne w drodze…* | *Nowe uniwersa, frakcje i mechaniki w trakcie rozwoju* |

---

## 🛠️ Uruchomienie lokalne

Gra działa natywnie w przeglądarce bez konieczności budowania projektu. Środowisko **Node.js** jest wymagane wyłącznie do uruchomienia lokalnego serwera deweloperskiego oraz skryptów testowych.

```bash
# 1. Sklonuj repozytorium
git clone [https://github.com/F4ntis/gwent-multiverse.git](https://github.com/F4ntis/gwent-multiverse.git)
cd gwent-multiverse

# 2. Uruchom lokalny serwer
node tools/local_server.js
