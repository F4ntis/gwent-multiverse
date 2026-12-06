// js/poker_config.js
// Classic script (not a module), loaded before gwent.js.
// Exposes window.POKER_CONFIG.

(function () {
    "use strict";

    window.POKER_CONFIG = Object.freeze({
        mode: "poker",
        scoring: "showdown",         // each row duels the opposite row; hands beat power
        flushRule: "category",       // "unique_power" | "category"
        exactRowSize: 5,
        bonuses: Object.freeze({
            POKER: 18,
            QUADS: 15,
            FULL_HOUSE: 12,
            FLUSH: 10,
            STRAIGHT: 9,
            TRIPS: 7,
            TWO_PAIR: 4,
            PAIR: 2,
            NONE: 0
        }),
        // Plain-English names. These are what players see on row badges and
        // in the combo announcement, so avoid poker slang such as "trips".
        labels: Object.freeze({
            POKER: "SAME-FACTION RUN",
            QUADS: "4 OF A KIND",
            FULL_HOUSE: "FULL HOUSE",
            FLUSH: "5 FROM ONE FACTION",
            STRAIGHT: "5 IN A ROW",
            TRIPS: "3 OF A KIND",
            TWO_PAIR: "TWO PAIRS",
            PAIR: "ONE PAIR",
            NONE: "NO COMBO"
        }),
        // Short explanations used by the in-game cheat sheet.
        descriptions: Object.freeze({
            POKER: "Five powers in a row, all from the same faction.",
            QUADS: "Four cards with the same power.",
            FULL_HOUSE: "Three cards with the same power plus a pair.",
            FLUSH: "Five cards from the same faction (any powers).",
            STRAIGHT: "Five powers in a row, for example 2-3-4-5-6.",
            TRIPS: "Three cards with the same power.",
            TWO_PAIR: "Two different pairs, for example 6-6-3-3-9.",
            PAIR: "Two cards with the same power.",
            NONE: "No matching powers and no run."
        }),
        aiWeights: Object.freeze({
            bonusMultiplier: 1.5,
            powerMultiplier: 1.0,
            overflowPenaltyMultiplier: 2.0,
            spySabotageMultiplier: 2.0,
            completionBonus: 3.0
        })
    });
})();
