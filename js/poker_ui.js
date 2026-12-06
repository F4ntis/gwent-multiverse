// js/poker_ui.js
// Cheat sheet + mode activation. Exposes window.mountPokerCheatSheet(),
// window.hidePokerCheatSheet(), window.activatePokerMode(), window.deactivatePokerMode(),
// window.announcePokerHand() and window.startPokerGame().

(function () {
    "use strict";

    function mountPokerCheatSheet() {
        if (document.querySelector(".poker-cheatsheet")) return;

        const btn = document.createElement("button");
        btn.className = "poker-help-btn";
        btn.setAttribute("aria-label", "Poker hand cheat sheet");
        btn.setAttribute("aria-expanded", "false");
        btn.textContent = "?";

        const panel = document.createElement("aside");
        panel.className = "poker-cheatsheet";
        panel.hidden = true;
        panel.setAttribute("aria-hidden", "true");

        const config = window.POKER_CONFIG || {};
        const labels = config.labels || {};
        const descriptions = config.descriptions || {};
        const bonuses = config.bonuses || {};

        const keys = ["POKER", "QUADS", "FULL_HOUSE", "FLUSH", "STRAIGHT", "TRIPS", "TWO_PAIR", "PAIR"];
        const fallbackDescriptions = {
            POKER: "Five powers in a row, all from the same faction.",
            QUADS: "Four cards with the same power.",
            FULL_HOUSE: "Three cards with the same power plus a pair.",
            FLUSH: "Five cards from the same faction (any powers).",
            STRAIGHT: "Five powers in a row, for example 2-3-4-5-6.",
            TRIPS: "Three cards with the same power.",
            TWO_PAIR: "Two different pairs.",
            PAIR: "Two cards with the same power."
        };

        let html = '<header><h2>Row Combos</h2>' +
            '<button class="poker-cheatsheet-close" aria-label="Close">✕</button></header>' +
            '<p class="poker-cheatsheet-intro">Each of your rows duels the row opposite it. ' +
            'The better combo wins the row; equal combos are decided by the row\'s power. ' +
            'Win 2 of 3 rows to win the round. Points only break ties.</p>' +
            '<table><thead><tr><th>Combo</th><th>How to make it</th><th>Rank</th></tr></thead><tbody>';
        for (const key of keys) {
            if (bonuses[key] === undefined) continue;
            html += '<tr data-rank="' + key + '"><td>' + (labels[key] || key) + '</td><td>' +
                (descriptions[key] || fallbackDescriptions[key] || "") +
                '</td><td>' + (keys.length - keys.indexOf(key)) + '</td></tr>';
        }
        html += '</tbody></table>';
        html += '<p class="poker-cheatsheet-example"><strong>Rank 8 beats 1.</strong> ' +
            'Pairs, three and four of a kind count with any number of cards in the row. ' +
            'Straight, flush and full house need exactly 5 cards.</p>';
        html += '<p class="poker-cheatsheet-note">A 6th card cancels the combo. An enemy spy in the row ' +
            'lowers its combo by one step. Cards with 0 power take up a slot but do not count toward a combo.</p>';
        panel.innerHTML = html;

        document.body.appendChild(btn);
        document.body.appendChild(panel);

        function toggle(open) {
            panel.hidden = !open;
            panel.setAttribute("aria-hidden", String(!open));
            btn.setAttribute("aria-expanded", String(open));
        }

        btn.addEventListener("click", () => toggle(panel.hidden));
        panel.querySelector(".poker-cheatsheet-close")
            .addEventListener("click", () => toggle(false));
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && !panel.hidden) toggle(false);
        });
    }

    function announcePokerHand(hand) {
        if (!hand || !hand.label || hand.handRank === "NONE") return;
        const existing = document.querySelector(".poker-hand-announce");
        if (existing) existing.remove();
        const el = document.createElement("div");
        el.className = "poker-hand-announce";
        el.dataset.rank = hand.handRank;
        el.textContent = hand.label;
        document.body.appendChild(el);
        setTimeout(() => el.remove(), 1900);
    }

    // Remove the poker-only UI without changing the saved game mode.
    function hidePokerCheatSheet() {
        document.querySelector(".poker-cheatsheet")?.remove();
        document.querySelector(".poker-help-btn")?.remove();
        document.querySelector(".poker-hand-announce")?.remove();
    }

    function activatePokerMode() {
        if (typeof game !== "undefined") game.pokerMode = true;
        try { localStorage.setItem("gm_mode", "poker"); } catch (e) { /* ignore */ }
    }

    function deactivatePokerMode() {
        if (typeof game !== "undefined") game.pokerMode = false;
        try { localStorage.setItem("gm_mode", "classic"); } catch (e) { /* ignore */ }
        hidePokerCheatSheet();
    }

    // Assign every card to one of the active collections. Legacy Cyberpunk
    // entries are hidden and must never leak into a poker deck.
    const POKER_COLLECTIONS = ["witcher3", "cyberpunk", "starwars", "witcher1"];
    const POKER_DECK_SIZE = 30;
    const POKER_SPECIAL_SLOTS = 2;
    const POKER_UNIT_ROWS = new Set(["close", "ranged", "siege", "agile"]);

    function pokerCollectionOf(card) {
        if (!card) return null;
        const group = typeof factions !== "undefined" && card.deck
            ? factions[card.deck]?.group
            : null;
        if (card.collection === "legacy-cyberpunk" || group === "legacy-cyberpunk")
            return null;
        const tags = Array.isArray(card.tags) ? card.tags : [];
        if (card.collection === "starwars" || group === "starwars" || tags.includes("starwars"))
            return "starwars";
        if (card.collection === "cyberpunk" || group === "cyberpunk" || tags.includes("nightcity"))
            return "cyberpunk";
        if (card.collection === "witcher" || group === "witcher1" || tags.includes("brothel"))
            return "witcher1";
        return "witcher3";
    }

    function pokerShuffle(list) {
        for (let i = list.length - 1; i > 0; i--) {
            const j = gameRandomInt(i + 1);
            [list[i], list[j]] = [list[j], list[i]];
        }
        return list;
    }

    // Old fallback: use a whole premade deck if the card pool is unavailable.
    function randomPremadePokerDeck() {
        if (typeof premade_deck === "undefined" || !Array.isArray(premade_deck) || !premade_deck.length)
            return null;
        if (typeof card_dict === "undefined" || !Array.isArray(card_dict))
            return null;

        const pool = premade_deck.filter(raw => {
            try {
                const factionKey = JSON.parse(raw).faction;
                const group = typeof factions !== "undefined" ? factions[factionKey]?.group : null;
                return group === "cyberpunk" || group === "witcher" ||
                    group === "starwars" || !group;
            } catch (e) {
                return false;
            }
        });
        const source = pool.length ? pool : premade_deck;
        const deck = JSON.parse(source[gameRandomInt(source.length)]);
        deck.cards = (deck.cards || []).map(c => Array.isArray(c)
            ? { index: c[0], count: c[1] }
            : c)
            // Weather is not part of Poker mode.
            .filter(c => { const d = card_dict[c.index]; return !(d && (d.deck === "weather" || d.row === "weather")); });
        const leaders = card_dict.filter(c => c.row === "leader" && c.deck === deck.faction);
        deck.leader = leaders.length
            ? leaders[gameRandomInt(leaders.length)]
            : card_dict.find(c => c.row === "leader");
        return deck;
    }

    // Build a true mixed deck: a random selection of cards from every active
    // collection (Witcher 3, Cyberpunk/Night City, Star Wars, Witcher 1/Brothel).
    // This gives far more variety than picking one premade deck per side.
    function randomPokerDeck() {
        if (typeof card_dict === "undefined" || !Array.isArray(card_dict))
            return randomPremadePokerDeck();
        if (typeof factions === "undefined" || !factions)
            return randomPremadePokerDeck();

        const units = {};
        POKER_COLLECTIONS.forEach(key => { units[key] = []; });
        const specials = [];
        const leaders = [];

        card_dict.forEach((card, index) => {
            if (!card) return;
            const collection = pokerCollectionOf(card);
            if (!collection) return;
            const count = Number(card.count);
            if (!Number.isFinite(count) || count <= 0) return;
            if (card.row === "leader") {
                leaders.push(index);
                return;
            }
            if (POKER_UNIT_ROWS.has(card.row))
                units[collection].push(index);
            else if (card.deck === "special" && card.row !== "weather")
                specials.push(index);
        });

        const groups = POKER_COLLECTIONS.filter(key => units[key].length);
        if (!groups.length || !leaders.length)
            return randomPremadePokerDeck();

        groups.forEach(key => pokerShuffle(units[key]));
        pokerShuffle(specials);

        // Take one card from every collection in turn, so no single faction can
        // dominate the deck. Two special/weather cards keep the original flavor.
        const specialCount = Math.min(POKER_SPECIAL_SLOTS, specials.length);
        const unitTarget = POKER_DECK_SIZE - specialCount;
        const chosen = [];
        let cursor = 0;
        while (chosen.length < unitTarget && cursor < POKER_DECK_SIZE * 20) {
            const key = groups[cursor % groups.length];
            cursor++;
            const index = units[key].pop();
            if (index !== undefined) chosen.push(index);
        }
        for (let i = 0; i < specialCount; i++) chosen.push(specials[i]);

        pokerShuffle(chosen);

        const leaderIndex = leaders[gameRandomInt(leaders.length)];
        const leader = card_dict[leaderIndex];
        if (!leader || !factions[leader.deck])
            return randomPremadePokerDeck();

        return {
            faction: leader.deck,
            leader,
            cards: chosen.map(index => ({ index, count: 1 }))
        };
    }

    // Start a poker match immediately with random decks for both players.
    // No faction screen and no deck builder are involved.
    function startPokerGame() {
        if (typeof game === "undefined" || typeof Player !== "function") return false;
        const meDeck = randomPokerDeck();
        const opDeck = randomPokerDeck();
        if (!meDeck || !opDeck || !meDeck.leader || !opDeck.leader) return false;

        if (typeof activatePokerMode === "function") activatePokerMode();
        else {
            game.pokerMode = true;
            try { localStorage.setItem("gm_mode", "poker"); } catch (e) { /* ignore */ }
        }
        // The help button belongs to an active poker match, not to the menus.
        mountPokerCheatSheet();

        game.isDraftMode = false;
        ["start-screen", "faction-select-screen", "deck-customization", "draft-screen", "end-screen"]
            .forEach(id => document.getElementById(id)?.classList.add("hide"));
        document.body.classList.remove("menu-open", "start-open", "draft-open", "faction-select-open");

        game.reset();
        player_me = new Player(0, "Player 1", meDeck);
        player_op = new Player(1, "Player 2", opDeck);
        if (typeof ControllerPokerAI === "function") player_op.controller = new ControllerPokerAI(player_op);
        game.startGame();
        return true;
    }

    window.mountPokerCheatSheet = mountPokerCheatSheet;
    window.hidePokerCheatSheet = hidePokerCheatSheet;
    window.activatePokerMode = activatePokerMode;
    window.deactivatePokerMode = deactivatePokerMode;
    window.announcePokerHand = announcePokerHand;
    window.startPokerGame = startPokerGame;
})();
