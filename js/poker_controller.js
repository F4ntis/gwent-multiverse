// js/poker_controller.js
// Separate bot for Poker mode. Classic ControllerAI is untouched; the poker
// bot plays for row combos: it picks a target row, keeps the 5-card limit in
// mind and values enemy-row sabotage. Loaded after gwent.js.

(function () {
    "use strict";
    if (typeof ControllerAI === "undefined") return;

    const SIZE = () => (window.POKER_CONFIG && POKER_CONFIG.exactRowSize) || 5;
    const bonusOf = cards => {
        try { return evaluateRow(cards, POKER_CONFIG).bonus; } catch (e) { return 0; }
    };
    const isUnit = c => c && c.isUnit && c.isUnit() && !c.isSpecial() && typeof c.basePower === "number";

    // Bonus of the matching powers already in the row, ignoring how many cards are
    // still missing (any other card can fill the row without breaking a pair).
    function partialBonus(cards) {
        const counts = {};
        for (const c of cards) if (c.basePower > 0) counts[c.basePower] = (counts[c.basePower] || 0) + 1;
        const v = Object.values(counts);
        const n = k => v.filter(x => x === k).length;
        if (n(4)) return POKER_CONFIG.bonuses.QUADS;
        if (n(3) && n(2)) return POKER_CONFIG.bonuses.FULL_HOUSE;
        if (n(3)) return POKER_CONFIG.bonuses.TRIPS;
        if (n(2) === 2) return POKER_CONFIG.bonuses.TWO_PAIR;
        if (n(2)) return POKER_CONFIG.bonuses.PAIR;
        return 0;
    }

    // Every k-subset of a small array.
    function* subsets(arr, k, start = 0, cur = []) {
        if (cur.length === k) { yield cur.slice(); return; }
        for (let i = start; i < arr.length; i++) {
            cur.push(arr[i]);
            yield* subsets(arr, k, i + 1, cur);
            cur.pop();
        }
    }

    class ControllerPokerAI extends ControllerAI {
        ownRows() {
            return this.player === player_me ? board.row.slice(3) : board.row.slice(0, 3);
        }

        isMine(c) { return c && (c.owner || c.holder) === this.player; }

        // Expected row bonus: the best combo reachable with `cards` plus cards from
        // `pool`, discounted by how many extra cards are still needed.
        potential(cards, pool) {
            const size = SIZE();
            if (cards.length > size) return 0;
            if (cards.length === size) return bonusOf(cards);
            const need = size - cards.length;
            let best = partialBonus(cards) * Math.pow(0.85, need);
            if (pool.length < need) return best;
            best = Math.max(best, 0);
            let tried = 0;
            for (const extra of subsets(pool, need)) {
                if (++tried > 400) break;
                best = Math.max(best, bonusOf(cards.concat(extra)));
            }
            // Each missing card is a turn the opponent can react in.
            return Math.max(best, partialBonus(cards) * Math.pow(0.85, need));
        }

        // Cards still in hand that could go to the given row.
        handPool(row, exclude) {
            return this.player.hand.cards.filter(c => c !== exclude && isUnit(c) &&
                !c.abilities.includes("spy") &&
                (c.row === row.type || (c.row === "agile" && (row.type === "close" || row.type === "ranged"))));
        }

        // Value change of the row's combo prospects if `card` is added to it.
        rowDelta(card, row) {
            const size = SIZE();
            const cards = row.cards.filter(c => this.isMine(c));        // enemy spies take no slot
            const pool = this.handPool(row, card);
            const before = cards.length > size ? 0 : this.potential(cards, pool.concat([card]));
            const after = this.potential(cards.concat([card]), pool);
            let delta = after - before;
            if (cards.length === size) delta -= bonusOf(cards) * 1.5;  // overflow kills a made combo
            if (cards.length + 1 === size && after > 0) delta += 2;    // closing the row
            // Stick to a row that is already being built instead of spreading cards.
            if (cards.length >= 1 && cards.length < size) delta += 2.5 * cards.length;
            return delta;
        }

        // Value of putting a spy into the enemy row (blocking its combo).
        spyBlock(row) {
            const size = SIZE();
            if (row.cards.some(c => this.isMine(c))) return 0;           // row already has my spy
            const cards = row.cards.filter(c => !this.isMine(c));
            // A spy only halves a finished combo, so it is worth half the bonus.
            if (cards.length === size) return bonusOf(cards) * 0.6;
            if (cards.length === size - 1) return partialBonus(cards) > 0 ? 2 : 0;
            return 0;
        }

        determineAgileRow(card) {
            if (!game.pokerMode) return super.determineAgileRow(card);
            const close = board.getRow(card, "close", card.holder);
            const ranged = board.getRow(card, "ranged", card.holder);
            const score = row => row.calcCardScore(card) + this.rowDelta(card, row);
            const a = score(close), b = score(ranged);
            return a > b ? close : b > a ? ranged : (gameRandom() > 0.5 ? close : ranged);
        }

        weightCard(card, max, data) {
            // The old poker delta must not be added on top of this bot's own.
            const old = window.pokerWeightDelta;
            window.pokerWeightDelta = null;
            let base;
            try { base = super.weightCard(card, max, data); }
            finally { window.pokerWeightDelta = old; }
            if (!isUnit(card) || card.abilities.includes("scorch") || card.abilities.includes("cyber_scorch"))
                return base;
            try {
                const isSpy = card.abilities.includes("spy");
                const row = card.row === "agile"
                    ? this.determineAgileRow(card)
                    : board.getRow(card, card.row, this.player);
                if (!row) return base;
                const delta = isSpy ? this.spyBlock(row) : this.rowDelta(card, row);
                // Keep a tiny weight so the bot never runs out of legal plays.
                return Math.max(0.1, base + delta * 1.5);
            } catch (e) {
                console.warn("poker AI weight failed", e);
                return base;
            }
        }

        // Do not pass while a row is close to a combo and the hand can finish it.
        weightPass() {
            const base = super.weightPass();
            if (!game.pokerMode || !base) return base;
            const open = this.ownRows().some(r => r.cards.length >= 2 && r.cards.length < SIZE() &&
                r.cards.every(c => this.isMine(c)) && this.handPool(r, null).length > 0);
            return open ? base * 0.1 : base;
        }

        // Starting-hand swap: drop the card that fits no pair or run.
        redraw() {
            const hand = this.player.hand.cards.filter(isUnit);
            if (!hand.length) return;
            const fit = c => {
                let s = c.basePower * 0.25;
                for (const o of hand) {
                    if (o === c) continue;
                    const d = Math.abs(o.basePower - c.basePower);
                    if (d === 0) s += 3; else if (d <= 2) s += 1;
                }
                return s;
            };
            const worst = hand.slice().sort((a, b) => fit(a) - fit(b))[0];
            if (worst && fit(worst) < 4) this.player.deck.swap(this.player.hand, worst);
        }
    }

    window.ControllerPokerAI = ControllerPokerAI;
})();
