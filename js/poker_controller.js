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
            if (game.pokerMode) {
                // Any unit may go into any row in poker, so the whole hand is
                // a valid pool for every row.
                return this.player.hand.cards.filter(c => c !== exclude && isUnit(c) &&
                    !c.abilities.includes("spy"));
            }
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
            const score = row => row.calcCardScore(card) * 0.25 + this.duelGain(card, row) * 2 + this.rowDelta(card, row) * 0.6;
            const a = score(close), b = score(ranged);
            return a > b ? close : b > a ? ranged : (gameRandom() > 0.5 ? close : ranged);
        }

        // Value of a row duel from my side: win/lose dominates, hand rank and power
        // margin shape the rest.
        duelValue(mine, theirs) {
            const r = pokerCompare(mine, theirs);
            return r * 12 + (mine.order - theirs.order) * 2.5 + Math.max(-10, Math.min(10, mine.power - theirs.power)) * 0.15;
        }

        // How much a card improves the duel of the row it lands in (or of the
        // enemy row, for a spy).
        duelGain(card, row) {
            const idx = board.row.indexOf(row);
            const opposite = board.row[5 - idx];
            const power = c => c === card ? row.calcCardScore(card) : (c.power || 0);
            const rowIsMine = this.ownRows().includes(row);
            const mineCards = rowIsMine ? row.cards : opposite.cards;
            const theirCards = rowIsMine ? opposite.cards : row.cards;
            const enemy = this.player.opponent();
            const eval2 = (extra) => {
                const m = pokerRowStrength(rowIsMine && extra ? mineCards.concat([card]) : mineCards, this.player, power);
                const t = pokerRowStrength(!rowIsMine && extra ? theirCards.concat([card]) : theirCards, enemy, power);
                return this.duelValue(m, t);
            };
            return eval2(true) - eval2(false);
        }

        weightCard(card, max, data) {
            // The old bonus-based delta must not be added on top of this bot's own.
            const old = window.pokerWeightDelta;
            window.pokerWeightDelta = null;
            let base;
            try { base = super.weightCard(card, max, data); }
            finally { window.pokerWeightDelta = old; }
            if (card.abilities.some(a => a.startsWith("scorch") || a === "cyber_scorch")) {
                // Poker Scorch burns a card from the enemy's best combo.
                const v = typeof pokerScorchValue === "function" ? pokerScorchValue(this.player) : 0;
                return v > 0 ? v : 0.1;
            }
            if (!isUnit(card))
                return base;
            try {
                const isSpy = card.abilities.includes("spy");
                const row = card.row === "agile"
                    ? this.determineAgileRow(card)
                    : board.getRow(card, card.row, this.player);
                if (!row) return base;
                const gain = this.duelGain(card, row);
                const build = isSpy ? 0 : this.rowDelta(card, row) * 0.6;
                // Raw power matters little now; hands and row duels decide the round.
                const spyDraw = isSpy ? 6 : 0;
                return Math.max(0.1, base * 0.25 + gain * 2 + build + spyDraw);
            } catch (e) {
                console.warn("poker AI weight failed", e);
                return base;
            }
        }

        // ---- Decision core -------------------------------------------------
        // The bot picks the single best play by value instead of rolling dice over
        // weights, and passes when no play is worth its card. Cards are scarce
        // (10 cards for up to 3 rounds), so every play has a cost.
        tune() {
            return Object.assign({
                cardCost: 2, powerCost: 0.3, build: 0.6, spy: 4,
                holdLead: 2, winningPass: 3, losingPass: 0
            }, window.POKER_BOT_TUNE || {});
        }

        optionScore(card, max, data) {
            const t = this.tune();
            if (card.abilities.some(a => a.startsWith("scorch") || a === "cyber_scorch")) {
                const v = typeof pokerScorchValue === "function" ? pokerScorchValue(this.player) : 0;
                return v > 0 ? v - t.cardCost : -99;
            }
            if (!isUnit(card)) {
                const w = super.weightCard(card, max, data);
                return Math.min(6, w * 0.2) - t.cardCost;
            }
            const isSpy = card.abilities.includes("spy");
            const cost = t.cardCost + t.powerCost * card.basePower - (isSpy ? t.spy : 0);
            if (isSpy) {
                const row = board.getRow(card, card.row, this.player);
                return row ? this.duelGain(card, row) - cost : -99;
            }
            // Any unit can go anywhere: score the best of my three rows.
            const size = SIZE();
            const rows = this.ownRows().filter(row =>
                row.cards.filter(c => this.isMine(c)).length < size);
            if (!rows.length) return -99;
            let best = -Infinity;
            for (const row of rows) {
                const gain = this.duelGain(card, row);
                const build = this.rowDelta(card, row) * t.build;
                best = Math.max(best, gain + build);
            }
            return best - cost;
        }

        // Place ordinary units into whichever row gives the best combo/duel
        // value. Spies and scorches keep their special placement rules.
        async playCard(card, max, data) {
            if (!game.pokerMode || !board.pokerMode() || !isUnit(card))
                return super.playCard(card, max, data);
            if (card.abilities.includes("spy") ||
                card.abilities.some(a => a.startsWith("scorch") || a === "cyber_scorch"))
                return super.playCard(card, max, data);
            const size = SIZE();
            const rows = this.ownRows().filter(row =>
                row.cards.filter(c => this.isMine(c)).length < size);
            if (!rows.length)
                return super.playCard(card, max, data);
            const t = this.tune();
            let best = null, bestScore = -Infinity;
            for (const row of rows) {
                const score = this.duelGain(card, row) +
                    this.rowDelta(card, row) * t.build +
                    row.calcCardScore(card) * 0.05;
                if (score > bestScore) { bestScore = score; best = row; }
            }
            await this.player.playCardToRow(card, best);
        }

        async startTurn(player, runId = game.runId) {
            if (!game.pokerMode || !board.pokerMode()) return super.startTurn(player, runId);
            if (!game.isCurrentRun(runId) || game.currPlayer !== player) return;
            const t = this.tune();
            const opp = player.opponent();
            if (opp.passed && player.winning) { await player.passRound(runId); return; }
            const max = this.getMaximums(), data = this.getBoardData();
            let best = null;
            for (const card of player.hand.cards) {
                let s;
                try { s = this.optionScore(card, max, data); } catch (e) { s = -50; }
                if (!best || s > best.s || (s === best.s && gameRandom() < 0.5)) best = { card, s };
            }
            let threshold = player.winning ? t.winningPass + (opp.passed ? 0 : t.holdLead) : t.losingPass;
            // Last life: never give a round away while there is still a useful play.
            if (player.health === 1) threshold = Math.min(threshold, -5);
            if (!best || best.s <= threshold) { await player.passRound(runId); return; }
            await this.playCard(best.card, max, data);
        }

        // Pass only when the row duels are won; never while behind on rows.
        weightPass() {
            if (!game.pokerMode || !board.pokerMode()) return super.weightPass();
            if (this.player.health === 1) return 0;
            const me = this.player, op = me.opponent();
            const dif = board.pokerDif() * (me === player_me ? 1 : -1);
            if (dif <= 0) return 0;
            const rowsAhead = Math.round(dif / 1000);
            // Ahead by two rows with fewer cards left than the opponent: bank the round.
            if (rowsAhead >= 2 && op.hand.cards.length - me.hand.cards.length > 1) return 60;
            return rowsAhead >= 2 ? 15 : 4;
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
