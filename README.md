<div align="center">

<img src="img/logo.png" width="420" alt="Gwent Multiverse Logo" />

### Multiple universes. One battlefield.

A free, fan-made browser card game inspired by Gwent from *The Witcher 3: Wild Hunt*, expanding across *Cyberpunk 2077* (Night City), *Star Wars*, upcoming universes, and a dedicated Poker mode.

<p>
  <a href="https://f4ntis.github.io/gwent-multiverse/">
    <img alt="Play Now" src="https://img.shields.io/badge/▶_PLAY_NOW-LIVE_DEMO-FFB300?style=for-the-badge" />
  </a>
  <a href="README.pl.md">
    <img alt="Polska wersja" src="https://img.shields.io/badge/🇵🇱_WERSJA-POLSKA-1a1a1a?style=for-the-badge" />
  </a>
</p>

<p>
  <img alt="Stack: Static HTML/CSS/JS" src="https://img.shields.io/badge/stack-HTML5%20%7C%20CSS3%20%7C%20Vanilla%20JS-2b3137?style=flat-square" />
  <img alt="Build Step: None" src="https://img.shields.io/badge/build-zero--config%20%2F%20no%20bundler-2ea44f?style=flat-square" />
  <img alt="Hosted on GitHub Pages" src="https://img.shields.io/badge/hosted-GitHub%20Pages-0969da?style=flat-square" />
  <img alt="License" src="https://img.shields.io/badge/license-code%20only-lightgrey?style=flat-square" />
</p>

<p>
  <a href="#-key-features">Features</a> •
  <a href="#-game-modes">Game Modes</a> •
  <a href="#-universes--factions">Universes & Factions</a> •
  <a href="#-local-development">Local Setup</a> •
  <a href="#-test-suite">Tests</a> •
  <a href="#-credits--legal">Credits</a>
</p>

<br />

<img src="img/board.jpg" width="100%" alt="The Gwent Multiverse game board" />

</div>

---

## ✨ Key Features

- **Zero Setup & Instant Play** — Pure static web application hosted on GitHub Pages. No account registration, downloads, or build steps required.
- **Expanding Multiverse** — Clash with decks from *The Witcher*, *Cyberpunk 2077*, *Star Wars*, and new universes added over time — each featuring distinct leaders, synergies, and special abilities.
- **Four Distinct Game Modes** — Switch between classic 3-round tactical matches, draft runs, poker-hand scoring, and a full card/leader editor.
- **Dedicated AI Opponents** — Play solo against custom AI logic, including a specialized AI built specifically to evaluate poker hands in *Gwint-Poker*.
- **Client-Side Customization** — Modify card stats, decks, and leaders in the *Deck Workshop* with automatic persistence in your browser's local storage.

---

## 🎮 Game Modes

| Mode | Core Rules & Gameplay |
| :--- | :--- |
| **1 vs 1 Classic** | Choose your faction, fine-tune your deck, and compete in a best-of-three tactical match against the AI. |
| **Multiverse Draft** | Select a curated card pool (*The Witcher 3*, *The Witcher 1 · Brothel*, or *Cyberpunk*), draft your deck step by step, and take it into battle. |
| **Gwint-Poker** | Every board row is scored as a poker hand. Win **2 out of 3 rows** to claim the round. Weather cards are disabled, and *Scorch* destroys the opponent's strongest hand combo. |
| **Deck Workshop** | Customize existing cards and leaders to experiment with balance and builds. Changes persist automatically in your browser. |

<details>
<summary><strong>🃏 How Gwint-Poker Scoring Works</strong></summary>

<br />

In **Gwint-Poker**, raw point totals are replaced by poker-style row combinations:
- **Supported Hands:** Pair, Straight, Faction Flush (cards belonging to the same faction), Full House, Four of a Kind, and more.
- **Round Resolution:** Each of the three combat rows is compared independently against the corresponding enemy row; winning at least 2 rows secures the round.
- **Special Rule Adjustments:** Weather effects are removed from play, while **Scorch** targets and eliminates the enemy's highest-ranking poker combination.

</details>

---

## 🌌 Universes & Factions

| Universe | Available Factions & Content |
| :--- | :--- |
| **The Witcher 3** | Northern Realms, Nilfgaard, Monsters, Scoia'tael, Skellige |
| **The Witcher 1** | Brothel *(standalone, fully editable faction)* |
| **Cyberpunk 2077** | Crew, Edgerunners, Corporations, Night City Gangs, Legends & Blackwall |
| **Star Wars** | Custom Star Wars factions, leaders, and dedicated special cards |
| *More coming soon…* | *New universes, factions, and mechanics in active development* |

---

## 🛠️ Local Development

The game runs natively in any modern web browser without bundlers or external runtime dependencies. **Node.js** is only required if you want to spin up the local development server or execute the automated rule tests.

```bash
# 1. Clone the repository
git clone [https://github.com/F4ntis/gwent-multiverse.git](https://github.com/F4ntis/gwent-multiverse.git)
cd gwent-multiverse

# 2. Start the lightweight local server
node tools/local_server.js
