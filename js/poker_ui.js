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
        btn.type = "button";
        btn.setAttribute("aria-label", "Poker rules");
        btn.setAttribute("title", "Poker rules");
        btn.setAttribute("aria-expanded", "false");
        btn.innerHTML = '<span aria-hidden="true">?</span>';

        const backdrop = document.createElement("div");
        backdrop.className = "poker-cheatsheet-backdrop";
        backdrop.hidden = true;

        const panel = document.createElement("aside");
        panel.className = "poker-cheatsheet";
        panel.hidden = true;
        panel.setAttribute("role", "dialog");
        panel.setAttribute("aria-label", "Row combos");

        const config = window.POKER_CONFIG || {};
        const labels = config.labels || {};
        const descriptions = config.descriptions || {};
        const bonuses = config.bonuses || {};
        const keys = ["QUADS", "FULL_HOUSE", "FLUSH", "STRAIGHT", "TRIPS", "TWO_PAIR", "PAIR"];

        let html = '<header><h2>Poker Rules</h2>' +
            '<button type="button" class="poker-cheatsheet-close" aria-label="Close">\u2715</button></header>' +
            '<p class="poker-cheatsheet-intro">Poker is one showdown: each of your rows duels the row opposite it. ' +
            'You may place any unit in any of your three rows. The better combo wins the row; equal combos are decided by the row\'s power. ' +
            'Win 2 of 3 rows to win the match.</p><div class="poker-combo-list">';
        for (const key of keys) {
            if (bonuses[key] === undefined) continue;
            html += '<div class="poker-combo" data-rank="' + key + '">' +
                '<span class="poker-combo-name">' + (labels[key] || key) + '</span>' +
                '<span class="poker-combo-rank">' + (keys.length - keys.indexOf(key)) + '</span>' +
                '<span class="poker-combo-desc">' + (descriptions[key] || "") + '</span></div>';
        }
        html += '</div><ul class="poker-cheatsheet-notes">' +
            '<li>Any unit may go into any of your three rows - its printed row does not restrict it. Spies keep their spy rule.</li>' +
            '<li>Top combo beats the one below it. Pairs and 3 or 4 of a kind count with any number of cards in the row; ' +
            'all-different, run and full house need exactly 5.</li>' +
            '<li>A 6th card cancels the combo. An enemy spy in the row lowers it by one step.</li>' +
            '<li>Scorch burns one card from the best combo on the enemy side. Heroes are immune.</li>' +
            '<li>Cards with 0 power fill a slot but never count toward a combo.</li>' +
            '<li>Decks have no weather or special cards, and leaders have no abilities.</li>' +
            '<li>Open this panel any time with the ? button in the corner.</li></ul>';
        panel.innerHTML = html;

        document.body.appendChild(backdrop);
        document.body.appendChild(btn);
        document.body.appendChild(panel);

        const small = () => window.matchMedia("(max-width: 900px), (pointer: coarse)").matches;

        // The board scales to the window, so anchor the button to the board's
        // right edge, vertically centred, and keep it a constant tappable size.
        // On mobile the button is CSS-pinned to the extreme right edge; only its
        // vertical position is computed here.
        function place() {
            const main = document.querySelector("main");
            if (!main) return;
            const r = main.getBoundingClientRect();
            const size = btn.offsetWidth || 40;
            const top = r.top + r.height / 2 - size / 2 - Math.max(6, r.height * 0.03);
            btn.style.top = top + "px";
            if (small()) {
                btn.style.left = "auto";
                btn.style.right = "max(4px, env(safe-area-inset-right))";
            } else {
                const left = Math.max(4, Math.min(r.right, window.innerWidth) - size - Math.max(6, r.width * 0.006));
                btn.style.left = left + "px";
                btn.style.right = "auto";
            }
            if (panel.hidden) return;
            if (small()) {
                panel.style.left = panel.style.right = panel.style.top = "";
                return;
            }
            panel.style.left = "auto";
            panel.style.right = (window.innerWidth - parseFloat(btn.style.left) + 10) + "px";
            const h = panel.offsetHeight;
            panel.style.top = Math.max(8, Math.min(window.innerHeight - h - 8, top + size / 2 - h / 2)) + "px";
        }

        function toggle(open) {
            panel.hidden = !open;
            backdrop.hidden = !(open && small());
            btn.setAttribute("aria-expanded", String(open));
            btn.classList.toggle("is-open", open);
            place();
        }

        btn.addEventListener("click", () => toggle(panel.hidden));
        backdrop.addEventListener("click", () => toggle(false));
        panel.querySelector(".poker-cheatsheet-close").addEventListener("click", () => toggle(false));
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && !panel.hidden) toggle(false);
        });
        window.addEventListener("resize", place);
        window.addEventListener("orientationchange", place);
        if (window.ResizeObserver) {
            const main = document.querySelector("main");
            if (main) new ResizeObserver(place).observe(main);
        }
        place();
        requestAnimationFrame(place);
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
        document.querySelector(".poker-cheatsheet-backdrop")?.remove();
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
            .filter(c => { const d = card_dict[c.index]; return !(d && (d.deck === "weather" || d.deck === "special" || d.row === "weather")); });
        const leaders = card_dict.filter(c => c.row === "leader" && c.deck === deck.faction);
        deck.leader = leaders.length
            ? leaders[gameRandomInt(leaders.length)]
            : card_dict.find(c => c.row === "leader");
        return deck;
    }

    // A shared, mirrored power recipe keeps both sides equally combo-ready.
    // Powers 2-8 are the sweet spot for pairs, full houses and runs; four
    // copies of each (plus two extras) give 30 cards and enough duplicates.
    function buildPokerRecipe() {
        const recipe = [];
        for (let power = 2; power <= 8; power++)
            for (let i = 0; i < 4; i++) recipe.push(power);
        recipe.push(5, 7);
        pokerShuffle(recipe);
        return recipe;
    }

    // Build one player's deck from the shared power recipe. Both players get the
    // same power spread; only the artwork, factions and abilities differ.
    function randomPokerDeck(recipe) {
        if (typeof card_dict === "undefined" || !Array.isArray(card_dict))
            return randomPremadePokerDeck();
        if (typeof factions === "undefined" || !factions)
            return randomPremadePokerDeck();

        const buckets = new Map(); // power -> [{index, collection, name}]
        const leaders = [];

        card_dict.forEach((card, index) => {
            if (!card) return;
            const collection = pokerCollectionOf(card);
            if (!collection) return;
            const count = Number(card.count);
            if (!Number.isFinite(count) || count <= 0) return;
            if (card.row === "leader") { leaders.push(index); return; }
            if (!POKER_UNIT_ROWS.has(card.row)) return;
            const power = Number(card.basePower ?? card.strength);
            if (!Number.isFinite(power) || power <= 0 || power > 10) return;
            // Cards that summon extra units create uncontrolled rows; keep them
            // out of poker so the 5-card puzzle stays readable.
            const abilityText = [card.ability,
                Array.isArray(card.abilities) ? card.abilities.join(" ") : card.abilities]
                .filter(Boolean).join(" ").toLowerCase();
            if (abilityText.includes("muster") || abilityText.includes("avenger")) return;
            if (!buckets.has(power)) buckets.set(power, []);
            buckets.get(power).push({ index, collection, name: card.name, power });
        });

        const powers = [...buckets.keys()].sort((a, b) => a - b);
        if (!leaders.length || !powers.length) return randomPremadePokerDeck();
        for (const p of powers) pokerShuffle(buckets.get(p));

        const plan = (Array.isArray(recipe) && recipe.length) ? recipe.slice() : buildPokerRecipe();
        const chosen = [];
        const usedNames = new Set();
        const usedCollections = [];

        function nearestPower(target) {
            return powers.reduce((best, p) =>
                Math.abs(p - target) < Math.abs(best - target) ? p : best, powers[0]);
        }

        function take(power) {
            for (const p of [power, nearestPower(power)]) {
                const list = buckets.get(p);
                if (!list || !list.length) continue;
                // Prefer a fresh name, then a collection not used recently.
                // Repeats are allowed only when the power pool is tiny.
                const ranked = list.slice().sort((a, b) => {
                    const au = usedNames.has(a.name) ? 1 : 0;
                    const bu = usedNames.has(b.name) ? 1 : 0;
                    if (au !== bu) return au - bu;
                    return usedCollections.lastIndexOf(a.collection) -
                        usedCollections.lastIndexOf(b.collection);
                });
                const cand = ranked[0];
                usedNames.add(cand.name);
                usedCollections.push(cand.collection);
                chosen.push(cand.index);
                return true;
            }
            return false;
        }

        for (const power of plan) {
            if (chosen.length >= POKER_DECK_SIZE) break;
            take(power);
        }
        while (chosen.length < POKER_DECK_SIZE) {
            if (!take(powers[gameRandomInt(powers.length)])) break;
        }
        pokerShuffle(chosen);

        const leaderIndex = leaders[gameRandomInt(leaders.length)];
        const leader = card_dict[leaderIndex];
        if (!leader || !factions[leader.deck] || chosen.length < 25)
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
        // Both sides draw from the same mirrored power recipe so the showdown
        // is decided by play, not by one deck rolling a better curve.
        const recipe = buildPokerRecipe();
        const meDeck = randomPokerDeck(recipe);
        const opDeck = randomPokerDeck(recipe);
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

    // ---- Scorch in Poker mode -------------------------------------------------
    // Burns one card from the best combo on the given side. Heroes are immune and
    // the scorching player's own rows are never touched.
    function sideRowsOf(player) {
        return player === player_me ? board.row.slice(3, 6) : board.row.slice(0, 3);
    }

    // The cards that make up the row's combo (own cards only).
    function comboCards(cards, player, strength) {
        const own = cards.filter(c => c && (c.owner || c.holder) === player && c.basePower > 0);
        const rank = strength.rank;
        if (rank === "NONE") return [];
        if (own.length === POKER_CONFIG.exactRowSize &&
            (rank === "STRAIGHT" || rank === "FLUSH" || rank === "FULL_HOUSE"))
            return own;
        const counts = {};
        own.forEach(c => { counts[c.basePower] = (counts[c.basePower] || 0) + 1; });
        return own.filter(c => counts[c.basePower] >= 2);
    }

    // Best scorch target on a side: { row, card, strength } or null.
    function pokerScorchTarget(player) {
        let best = null;
        for (const row of sideRowsOf(player)) {
            const strength = pokerRowStrength(row.cards, player);
            const target = comboCards(row.cards, player, strength).filter(c => !c.hero)
                .reduce((a, c) => !a || c.power > a.power ? c : a, null);
            if (!target) continue;
            if (!best || strength.order > best.strength.order ||
                (strength.order === best.strength.order && strength.power > best.strength.power))
                best = { row, card: target, strength };
        }
        return best;
    }

    async function pokerScorchSide(player) {
        const best = pokerScorchTarget(player);
        if (!best) return;
        await best.card.animate("scorch", true, false);
        await board.toGrave(best.card, best.row);
    }

    // Called by Row.scorch(); `row` belongs to the side that is being hit.
    async function pokerScorch(row) {
        const side = row.elem_parent.parentElement.id === "field-op" ? player_op : player_me;
        await pokerScorchSide(side);
    }

    // How much a scorch played by `player` is worth to the bot.
    function pokerScorchValue(player) {
        const best = pokerScorchTarget(player.opponent());
        return best ? 2 + best.strength.order * 3 : 0;
    }

    window.pokerScorch = pokerScorch;
    window.pokerScorchSide = pokerScorchSide;
    window.pokerScorchValue = pokerScorchValue;
    window.mountPokerCheatSheet = mountPokerCheatSheet;
    window.hidePokerCheatSheet = hidePokerCheatSheet;
    window.activatePokerMode = activatePokerMode;
    window.deactivatePokerMode = deactivatePokerMode;
    window.announcePokerHand = announcePokerHand;
    window.startPokerGame = startPokerGame;
    window.randomPokerDeck = randomPokerDeck;
})();
