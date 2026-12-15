"use strict";

// Rule and action-target tests from GDD §6.1. Run: node tools/test_nightcity_rules.js

const assert = require("assert");
const {
	isCombatUnitCard, ncScoreCard, ncCleaveTargets, ncMedicResurrections, ncSpyDrawCount
} = require("../js/nightcity_rules.js");

const card = (name, basePower, abilities = [], extra = {}) =>
	Object.assign({ name, basePower, abilities, damage: 0, dynamicBonus: 0 }, extra);

let passed = 0;
function check(id, actual, expected, note) {
	assert.deepStrictEqual(actual, expected, `${id}: ${note}`);
	console.log(`  ${id} OK — ${note}`);
	passed++;
}

console.log("GDD v4 rule scenarios (pure scoring rules):");

// Special row markers are not combat units and cannot be selected as action-card targets.
check("ACT-01", [
	isCombatUnitCard({ faction: "crew", row: "close", hero: false }),
	isCombatUnitCard({ faction: "crew", row: "close", hero: true }),
	isCombatUnitCard({ faction: "special", row: "close", hero: false, name: "Take Control Token" }),
	isCombatUnitCard({ faction: "crew", row: "weather", hero: false })
], [true, false, false, false], "ordinary unit, Hero, Take Control token and weather classify correctly");

// S01 — Rebecca + Pilar: pair ×2
const rebecca = card("Rebecca", 5, ["nc_pair"]);
const pilar = card("Pilar", 5, ["nc_pair"]);
check("S01", [ncScoreCard(rebecca, { bondCount: 2 }), ncScoreCard(pilar, { bondCount: 2 })], [10, 10], "Rebecca + Pilar → 10 each, 20 total");

// S02 — pair + row buff
check("S02", [ncScoreCard(rebecca, { bondCount: 2, horn: 1 }), ncScoreCard(pilar, { bondCount: 2, horn: 1 })], [20, 20], "Rebecca + Pilar + Adrenaline Converter → 20 each, 40 total");

// S03 — 3× MaxTac Squadron + Synapse Burnout (row effect before Bond)
const maxTac = card("MaxTac Squadron", 5, ["bond"]);
check("S03", [0, 1, 2].map(() => ncScoreCard(maxTac, { rowEffect: true, bondCount: 3 })), [2, 2, 2], "3× MaxTac + Synapse Burnout → 2 each, 6 total");

// S04 — Falco + Meshuga (Morale excludes itself)
const falco = card("Falco", 2, ["morale"]);
const meshuga = card("Meshuga", 2, ["morale"]);
check("S04", [ncScoreCard(falco, { morale: 1 }), ncScoreCard(meshuga, { morale: 1 })], [3, 3], "Falco + Meshuga → 3 each, 6 total");

// S05 — Brotherhood: 3 copies of Japantown Jonin at 4 (12 total)
const jonin = card("Japantown Jonin", 4, ["muster"]);
check("S05", [0, 1, 2].map(() => ncScoreCard(jonin, {})).reduce((a, b) => a + b, 0), 12, "3× Japantown Jonin → 12 total");

// S06 — Cleave below 10 destroys nothing, at 10 destroys the strongest
const weak = [card("A", 4), card("B", 5)].map(c => ({ ...c, ctx: {} }));
check("S06", ncCleaveTargets(weak).length, 0, "Cleave at 9 total power → nothing dies");
const strong = [card("A", 4), card("B", 6)].map(c => ({ ...c, ctx: {} }));
check("S06", ncCleaveTargets(strong).map(c => c.name), ["B"], "Cleave at 10 total power → the strongest dies");

// S07 — Night City Spies always draw 2, including when revived by a Medic.
check("S07", [ncSpyDrawCount(card("Kiwi", 5, ["spy"])), ncSpyDrawCount(card("Kiwi", 5, ["spy"], { fromMedic: true }))], [2, 2], "Spy from hand or revived by a Medic draws 2");

// S08 — Medic: no artificial chain limit; the graveyard controls available revives
check("S08", [0, 1, 2, 10, 100, -1].map(ncMedicResurrections),
	[true, true, true, true, true, false], "Medic chains continue while eligible cards remain in the graveyard");

// S09 — Hero ignores row effect
const hero = card("V", 15, [], { hero: true });
check("S09", ncScoreCard(hero, { rowEffect: true, bondCount: 3, morale: 3, horn: 1 }), 15, "Hero in a row with a row effect → 15");

console.log(`\n${passed} rule tests passed (GDD scenarios and action-target checks).`);
