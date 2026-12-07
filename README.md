<div align="center">

<img src="img/logo.png" width="420" alt="Gwent Multiverse logo" />

**Two worlds. One battlefield.**

A free, fan-made browser card game inspired by Gwent from *The Witcher 3: Wild Hunt*, expanded with *Cyberpunk 2077* (Night City), *Star Wars* and a Poker mode.

<p>
<img alt="Static site" src="https://img.shields.io/badge/site-static%20HTML%2FJS-informational" />
<img alt="No build" src="https://img.shields.io/badge/build-none-brightgreen" />
<img alt="GitHub Pages" src="https://img.shields.io/badge/hosted-GitHub%20Pages-blue" />
</p>

**[▶ Play now](https://f4ntis.github.io/gwent-multiverse/)** · [🇵🇱 Polski](README.pl.md)

<img src="img/board.jpg" width="100%" alt="The Gwent Multiverse game board" />

</div>

## Features

- **No setup** — a static website: no account, download, install or build step.
- **Three universes** — Witcher, Night City and Star Wars factions, each with its own leaders and abilities.
- **Four game modes** — Classic, Draft, Poker and Deck Workshop.
- **AI opponent** — including a dedicated AI for Poker mode.

## Game modes

| Mode | Description |
| --- | --- |
| **1 vs 1 Classic** | Pick a faction, customize your deck and play a three-round match against the AI. |
| **Multiverse Draft** | Choose a pool (Witcher 3, Witcher 1 · Brothel or Cyberpunk), pick cards and play with the deck you drafted. |
| **Gwint-Poker** | Every row is judged as a poker hand (pair, straight, flush by faction, full house, four of a kind…). Win 2 of 3 rows to take the round. No weather; Scorch breaks the best enemy combo. |
| **Deck Workshop** | Edit cards and leaders. Settings are saved in your browser. |

## Factions

| Universe | Factions |
| --- | --- |
| **The Witcher 3** | Northern Realms, Nilfgaard, Monsters, Scoia'tael, Skellige |
| **The Witcher 1** | Brothel (separate, editable faction) |
| **Cyberpunk 2077** | Crew, Edgerunners, Corporations, Night City Gangs, Legends & Blackwall |
| **Star Wars** | Own factions, leaders and special cards |

## Run locally

```bash
node tools/local_server.js
```

Open `http://localhost:8123/`. Node.js is only needed for the local server and test scripts.

## Tests

```bash
node tools/test_poker_rules.js
node tools/test_nightcity_rules.js
node tools/test_draft_pools.js
node tools/test_brothel_deck.js
```

## Credits

- Author: [Szymon Turkiewicz (F4ntis)](https://github.com/F4ntis)
- Many sound effects are based on work by [RandomPianist](https://github.com/RandomPianist/gwent-classic-v3.1).
- [`LICENSE`](LICENSE) covers the software only, not third-party artwork, logos or music. See [`docs/ASSET_INVENTORY.md`](docs/ASSET_INVENTORY.md).
- Fan-made project, not affiliated with CD PROJEKT RED or CD PROJEKT.

---

🌐 English · [Polski](README.pl.md)
