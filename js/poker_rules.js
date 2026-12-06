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

    window.evaluateRow = evaluateRow;
    window.getRowStatus = getRowStatus;
    window.POKER_HANDS = POKER_HANDS;
    window.isPokerStraight = isStraight;
    window.isPokerFlush = isFlush;
})();
