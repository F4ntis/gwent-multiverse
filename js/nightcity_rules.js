"use strict";

/**
 * Pure card rules for Night City (GDD v4, §3).
 * Order: base → row effect (1) → Pair/Bond (×2) → Morale (+1) → row buff (×2).
 * The module works both in the browser and in Node.js (tests).
 */

function isCombatUnitCard(card) {
	return !!card && card.faction !== "special" && card.faction !== "weather" &&
		!card.hero && ["close", "ranged", "siege", "agile"].includes(card.row);
}

function ncScoreCard(card, ctx = {}) {
	const base = Number(card.basePower) || 0;
	const damage = Number(card.damage) || 0;
	const dynamicBonus = Number(card.dynamicBonus) || 0;
	const abilities = card.abilities || [];
	let total = Math.max(0, base - damage);

	// Heroes are immune to all external effects.
	if (card.hero) return Math.max(0, total + dynamicBonus);

	// Row effect (Towerfall / Synapse Burnout / Memory Relapse).
	if (ctx.rowEffect) total = 1;

	// Spy power doubling (engine fallback, unused by GDD decks).
	if (ctx.doubleSpy && abilities.includes("spy")) total *= 2;

	// Pair / Bond: exactly ×2, a third copy does not increase the multiplier.
	if ((ctx.bondCount || 0) >= 2) total *= 2;

	// Morale: +1 for the other ordinary units in this row.
	total += Number(ctx.morale) || 0;

	// Row buff (Adrenaline Converter / leader): ×2, does not stack.
	if ((ctx.horn || 0) > 0) total *= 2;

	return Math.max(0, total + dynamicBonus);
}

/** Returns the individual power of each card in a row. */
function ncScoreRow(cards, ctxForCard) {
	return cards.map((card, i) => ncScoreCard(card, ctxForCard(card, i)));
}

/**
 * Cleave / leaders: whether the opposing row totals >= 10 and which units die.
 * Heroes count toward the total but are never destroyed.
 */
function ncCleaveTargets(units, threshold = 10) {
	const total = units.reduce((sum, card) => sum + ncScoreCard(card, card.ctx || {}), 0);
	if (total < threshold) return [];
	const ordinary = units.filter(card => !card.hero);
	if (!ordinary.length) return [];
	const max = Math.max(...ordinary.map(card => ncScoreCard(card, card.ctx || {})));
	return ordinary.filter(card => ncScoreCard(card, card.ctx || {}) === max);
}

/** Medics have no artificial chain-depth cap; each revive consumes a real graveyard card. */
function ncMedicResurrections(depth) {
	return Number.isInteger(depth) && depth >= 0;
}

/** S07: a Spy played from hand draws 2 cards, a resurrected one draws 1. */
function ncSpyDrawCount(card) {
	return card && card.fromMedic ? 1 : 2;
}

if (typeof module !== "undefined" && module.exports) {
	module.exports = { isCombatUnitCard, ncScoreCard, ncScoreRow, ncCleaveTargets, ncMedicResurrections, ncSpyDrawCount };
}
if (typeof globalThis !== "undefined") {
	Object.assign(globalThis, { isCombatUnitCard, ncScoreCard, ncScoreRow, ncCleaveTargets, ncMedicResurrections, ncSpyDrawCount });
}
