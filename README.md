<div align="center">

<img src="img/logo.png" width="420" alt="Gwent Multiverse logo" />

# Gwent Multiverse

**Two worlds. One battlefield.**

A free, fan-made browser card game inspired by Gwent in **The Witcher 3: Wild Hunt**, expanded with **Cyberpunk 2077 / Night City**, **Star Wars** and a brand-new **Poker** mode.

<p>
<img alt="Static site" src="https://img.shields.io/badge/site-static%20HTML%2FJS-informational" />
<img alt="No build" src="https://img.shields.io/badge/build-none-brightgreen" />
<img alt="Hosted on GitHub Pages" src="https://img.shields.io/badge/hosted-GitHub%20Pages-blue" />
<img alt="Fan-made" src="https://img.shields.io/badge/project-fan--made-orange" />
</p>

<p>
<a href="https://f4ntis.github.io/gwent-multiverse/"><b>▶ Play now</b></a> ·
<a href="#game-modes">Game modes</a> ·
<a href="#run-locally">Run locally</a> ·
<a href="README.pl.md">🇵🇱 Polski</a>
</p>

<img src="img/board.jpg" width="100%" alt="The Gwent Multiverse game board" />

<br />

<img src="img/lg/neutral_geralt.jpg" width="28%" alt="Geralt of Rivia card art" />
<img src="img/lg/nc_crew_v.jpg" width="28%" alt="V card art from Night City" />

</div>

## Highlights

- 🃏 **Four ways to play** — Classic, Multiverse Draft, Deck Workshop and Gwint-Poker.
- 🌍 **Multiple universes** — Witcher, Night City and Star Wars factions with unique leaders and abilities.
- 🤖 **AI opponents** — including a dedicated AI that actually understands poker hands.
- 🌐 **Zero setup** — a static website: no account, download, package install or build step.

## About

Build a deck, choose a leader and face the AI in a classic Gwent match—or draft from separate Witcher 3, Witcher 1, and Cyberpunk collections. The game runs as a static website: no account, download, package install or build step is required.

## Game modes

- **1 vs 1 Classic** — choose a Witcher 3 faction, the separate **Brothel** (Witcher 1) faction, or a Night City faction; customize its deck and play a three-round match against the AI. Brothel uses its 27-card unit pool and shares Witcher 3 neutral, weather, and special cards.
- **Multiverse Draft** — choose one of three distinct pools: **The Witcher 3**, **The Witcher 1 · Brothel**, or **Cyberpunk**. The Witcher 1 pool contains Brothel units plus shared Witcher 3 neutral, weather, and special cards. Pick between cards, then play with the deck you drafted.
- **Gwint-Poker** — a showdown mode: each row is judged as a poker hand (pair, straight, flush by faction, full house, four of a kind…). Win two of three rows to take the round. Weather is removed and Scorch breaks the opponent's best combo. A built-in cheat sheet is available in-game.
- **Deck Workshop** — adjust cards and leaders; deck settings are saved in your browser.

## Factions

**The Witcher 3:** Northern Realms, Nilfgaard, Monsters, Scoia'tael and Skellige.

**The Witcher 1:** Brothel — a separate, editable faction with its own leaders and unit pool.

**Cyberpunk 2077 / Night City:** Crew, Edgerunners, Corporations, Night City Gangs, and Legends & Blackwall.

Star Wars adds its own factions, leaders and special cards.

Night City adds faction traits, leaders, card abilities and row effects while retaining the shared Gwent board and round structure.

## Run locally

To serve the game locally, run:

```powershell
node tools/local_server.js
```

Then visit `http://localhost:8123/`. Node.js is only needed for the local preview server and validation scripts; the published game itself is a static site.

## Deployment

The public site is hosted with GitHub Pages at [f4ntis.github.io/gwent-multiverse](https://f4ntis.github.io/gwent-multiverse/). Every push to `main` triggers the workflow in [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml).

## Project structure

| Path | Contents |
| --- | --- |
| `index.html`, `style.css` | Static-site entry point and presentation |
| `js/` | Game engine, card data, faction rules, Draft pools and Night City integration |
| `img/lg/`, `img/sm/` | Large card art and small board-card art |
| `img/icons/`, `img/logos/` | Interface icons and franchise marks |
| `sfx/`, `music/`, `svg/` | Sound effects, music and vector interface assets |
| `tools/` | Local server and data/asset validation utilities |
| `docs/` | Asset inventory and maintenance notes |
| `LICENSE` | Project license and distribution terms |

The artwork folders are grouped by their role and display size. The game has no build step or runtime backend.

## Checks

Run these commands from the repository root:

```powershell
node tools/validate_asset_references.js
node tools/validate_nightcity_data.js
node tools/test_nightcity_rules.js
node tools/test_nc_artwork.js
node tools/test_draft_pools.js
node tools/test_brothel_deck.js
```

## Credits and notices

- Project author and contributor: [Szymon Turkiewicz (F4ntis)](https://github.com/F4ntis).
- Many sound effects are based on or adapted from work provided by [RandomPianist](https://github.com/RandomPianist/gwent-classic-v3.1); the project credits their contribution here.
- [`LICENSE`](LICENSE) applies to the software identified in that file. It does not establish redistribution rights for third-party game artwork, logos, music, or other franchise assets. Confirm those rights before publishing or redistributing the project.
- See [`docs/ASSET_INVENTORY.md`](docs/ASSET_INVENTORY.md) for asset-maintenance notes.
- This is a fan-made project and is not affiliated with CD PROJEKT RED or CD PROJEKT.

---

<div align="center">

🌐 **Language:** English · [🇵🇱 Polski](README.pl.md)

</div>
