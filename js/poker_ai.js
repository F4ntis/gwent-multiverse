// js/poker/poker_ai.js
// Helper dla ControllerAI. Wystawia window.pokerWeightDelta(card, row, player).
// Wywoływane z gwent.js w weightCard() oraz weightRowChangeTrue().

(function () {
    "use strict";

    function pokerWeightDelta(card, row, player) {
        if (!window.game || !game.pokerMode) return 0;
        if (typeof window.evaluateRow !== "function") return 0;
        if (!window.POKER_CONFIG) return 0;
        if (!card || !row || !row.cards) return 0;
        if (card.isSpecial && card.isSpecial()) return 0;
        if (card.row === "weather") return 0;
        if (card.abilities && (card.abilities.includes("scorch") ||
            card.abilities.includes("cyber_scorch"))) return 0;

        const config = window.POKER_CONFIG;
        const W = config.aiWeights || {};
        let delta = 0;

        try {
            const rowCards = row.cards;
            const ownNow = rowCards.filter(c =>
                c.holder === player || c.owner === player);
            const hasIntruder = rowCards.length !== ownNow.length;

            // 1) Delta bonusu dla własnego rzędu
            if (!hasIntruder) {
                const beforeBonus = rowCards.length === config.exactRowSize
                    ? evaluateRow(rowCards, config).bonus
                    : 0;
                const simCards = rowCards.concat([card]);
                const ownSim = simCards.filter(c =>
                    c.holder === player || c.owner === player);
                const hasIntruderSim = simCards.length !== ownSim.length;
                const afterBonus = (!hasIntruderSim &&
                    simCards.length === config.exactRowSize)
                    ? evaluateRow(simCards, config).bonus
                    : 0;

                delta += (afterBonus - beforeBonus) * (W.bonusMultiplier || 1.5);

                // 2) Premia za domknięcie 4 → 5
                if (rowCards.length === 4 && afterBonus > 0) {
                    delta += (W.completionBonus || 3.0) * 3;
                }
            }

            // 3) Kara za overflow własnego rzędu (5 → 6)
            if (!hasIntruder && rowCards.length === config.exactRowSize) {
                const lostBonus = evaluateRow(rowCards, config).bonus;
                delta -= lostBonus * (W.overflowPenaltyMultiplier || 2.0);
            }

            // 4) Sabotaż Szpiegiem rzędu przeciwnika z aktywnym bonusem
            if (card.abilities && card.abilities.includes("spy")) {
                if (rowCards.length > 0) {
                    const first = rowCards[0];
                    const rowOwner = first.owner || first.holder;
                    if (rowOwner && rowOwner !== player &&
                        rowCards.length === config.exactRowSize) {
                        try {
                            const enemyBonus = evaluateRow(rowCards, config).bonus;
                            if (enemyBonus > 0) {
                                delta += enemyBonus * (W.spySabotageMultiplier || 2.0);
                            }
                        } catch (e) { /* ignore */ }
                    }
                }
            }
        } catch (e) {
            console.warn("pokerWeightDelta failed", e);
        }
        return delta;
    }

    window.pokerWeightDelta = pokerWeightDelta;
})();