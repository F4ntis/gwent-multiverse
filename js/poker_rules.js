// js/poker/poker_rules.js
// Czysta logika. Wystawia window.evaluateRow, window.getRowStatus itd.
// Nie importuje niczego poza window.POKER_CONFIG.

(function () {
    "use strict";

    function evaluateRow(cards, config) {
        config = config || window.POKER_CONFIG;
        if (!Array.isArray(cards) || cards.length !== 5) {
            throw new TypeError(
                "evaluateRow wymaga dokładnie 5 kart, otrzymano " +
                (cards ? cards.length : "null")
            );
        }
        for (const c of cards) {
            if (!c || typeof c.basePower !== "number" || Number.isNaN(c.basePower)) {
                throw new TypeError(
                    "Karta bez poprawnego basePower: " +
                    (c && c.name ? c.name : "null")
                );
            }
        }

        // Karty z basePower = 0 liczą się do slotu (5 kart), ale nie do handu.
        const effective = cards.filter(c => c.basePower > 0);
        const commonBreakdown = {
            values: cards.map(c => c.basePower).sort((a, b) => a - b),
            effectiveCount: effective.length
        };

        if (effective.length < 5) {
            return {
                handRank: "NONE",
                bonus: 0,
                label: config.labels.NONE,
                breakdown: commonBreakdown
            };
        }

        const powers = effective.map(c => c.basePower);
        const counts = {};
        for (const p of powers) counts[p] = (counts[p] || 0) + 1;

        const uniqSorted = [...new Set(powers)].sort((a, b) => a - b);
        const straight = isStraight(uniqSorted);
        const flush = isFlush(effective, config, uniqSorted, straight);
        // "Color" for the straight flush. Cards expose deck/faction or a
        // collection; prefer an explicit category when data provides one.
        const sameCategory = isSameCategory(effective);

        const groups = { four: [], three: [], two: [] };
        for (const key of Object.keys(counts)) {
            const p = Number(key);
            const n = counts[key];
            if (n === 4) groups.four.push(p);
            else if (n === 3) groups.three.push(p);
            else if (n === 2) groups.two.push(p);
        }

        const breakdown = Object.assign({}, commonBreakdown, {
            counts,
            straight,
            flush,
            sameCategory,
            categories: effective.map(categoryOf)
        });

        const mk = (rank, extra) => ({
            handRank: rank,
            bonus: config.bonuses[rank],
            label: config.labels[rank],
            breakdown: extra ? Object.assign({}, breakdown, extra) : breakdown
        });

        if (straight && sameCategory) return mk("POKER");
        if (groups.four.length === 1) return mk("QUADS", { value: groups.four[0] });
        if (groups.three.length === 1 && groups.two.length === 1) {
            return mk("FULL_HOUSE", { three: groups.three[0], pair: groups.two[0] });
        }
        if (flush) return mk("FLUSH");
        if (straight) return mk("STRAIGHT");
        if (groups.three.length === 1) return mk("TRIPS", { value: groups.three[0] });
        if (groups.two.length === 2) return mk("TWO_PAIR", { values: groups.two });
        if (groups.two.length === 1) return mk("PAIR", { value: groups.two[0] });
        return mk("NONE");
    }

    function isStraight(uniqSorted) {
        if (uniqSorted.length !== 5) return false;
        for (const v of uniqSorted) {
            if (!Number.isInteger(v)) return false;
        }
        return uniqSorted[4] - uniqSorted[0] === 4;
    }

    function categoryOf(card) {
        if (!card) return null;
        if (card.category !== undefined && card.category !== null) return card.category;
        if (card.faction !== undefined && card.faction !== null) return card.faction;
        if (card.collection !== undefined && card.collection !== null) return card.collection;
        return null;
    }

    function isSameCategory(cards) {
        const cats = cards.map(categoryOf);
        if (cats.some(c => c === null || c === undefined || c === "")) return false;
        return cats.every(c => c === cats[0]);
    }

    function isFlush(cards, config, uniqSorted, straight) {
        if (config.flushRule === "category") {
            return isSameCategory(cards);
        }
        // "unique_power": 5 unique powers that do NOT form a straight.
        return uniqSorted.length === 5 && !straight;
    }

    function getRowStatus(cards, config) {
        config = config || window.POKER_CONFIG;
        const count = cards ? cards.length : 0;
        const max = config.exactRowSize;
        const isFull = count === max;
        const isOverflow = count > max;
        let activeHand = null;
        if (isFull) {
            try {
                activeHand = evaluateRow(cards, config);
            } catch (e) {
                activeHand = null;
            }
        }
        return { count, max, isFull, isOverflow, activeHand };
    }

    const POKER_HANDS = [
        "POKER", "QUADS", "FULL_HOUSE", "FLUSH", "STRAIGHT",
        "TRIPS", "TWO_PAIR", "PAIR"
    ];

    // ---- Showdown: every row duels the opposite row; hands decide, power breaks ties.
    const RANK_ORDER = ["NONE", "PAIR", "TWO_PAIR", "TRIPS", "STRAIGHT", "FLUSH",
        "FULL_HOUSE", "QUADS", "POKER"];

    function ownerOf(card) { return card.owner || card.holder; }

    // Strength of one row for `player`. Rows with fewer than 5 own cards only
    // count matching powers (pair, two pair, three or four of a kind); straight,
    // flush and full house need all 5. Enemy spies lower the hand by one step.
    function pokerRowStrength(cards, player, powerOf, config) {
        config = config || window.POKER_CONFIG;
        powerOf = powerOf || (c => c.power || 0);
        const own = cards.filter(c => c && ownerOf(c) === player);
        const spies = cards.length - own.length;
        let rank = "NONE";
        if (own.length === config.exactRowSize) {
            try { rank = evaluateRow(own, config).handRank; } catch (e) { rank = "NONE"; }
        } else if (own.length < config.exactRowSize) {
            const counts = {};
            for (const c of own) if (c.basePower > 0) counts[c.basePower] = (counts[c.basePower] || 0) + 1;
            const v = Object.values(counts).sort((a, b) => b - a);
            rank = v[0] >= 4 ? "QUADS" : v[0] === 3 ? "TRIPS"
                : v[0] === 2 && v[1] === 2 ? "TWO_PAIR" : v[0] === 2 ? "PAIR" : "NONE";
        }
        let order = RANK_ORDER.indexOf(rank);
        if (spies > 0) order = Math.max(0, order - 1);
        return {
            rank: RANK_ORDER[order], order, spies, count: own.length,
            power: own.reduce((sum, c) => sum + powerOf(c), 0)
        };
    }

    // 1 if a wins the row, -1 if b wins, 0 if equal (hand first, then power).
    function pokerCompare(a, b) {
        if (a.order !== b.order) return a.order > b.order ? 1 : -1;
        if (a.power !== b.power) return a.power > b.power ? 1 : -1;
        return 0;
    }

    window.POKER_RANK_ORDER = RANK_ORDER;
    window.pokerRowStrength = pokerRowStrength;
    window.pokerCompare = pokerCompare;
    window.evaluateRow = evaluateRow;
    window.getRowStatus = getRowStatus;
    window.POKER_HANDS = POKER_HANDS;
    window.isPokerStraight = isStraight;
    window.isPokerFlush = isFlush;
})();
