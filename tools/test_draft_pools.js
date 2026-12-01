"use strict";

const assert = require("node:assert/strict");
const { matches } = require("../js/draft_pools.js");

const factions = {
	realms: { group: "witcher" },
	brothel: { group: "witcher" },
	nc_crew: { group: "cyberpunk" },
	arasaka: { group: "legacy-cyberpunk" }
};
const cards = {
	witcher3Unit: { deck: "realms", collection: "witcher" },
	witcher1Unit: { deck: "brothel", collection: "witcher" },
	witcherShared: { deck: "neutral", collection: "witcher" },
	witcherWeather: { deck: "weather", collection: "witcher" },
	cyberpunkUnit: { deck: "nc_crew", collection: "cyberpunk" },
	legacyUnit: { deck: "arasaka", collection: "legacy-cyberpunk" },
	legacySpecial: { deck: "special", collection: "legacy-cyberpunk" }
};

assert.equal(matches(cards.witcher3Unit, "witcher3", factions), true);
assert.equal(matches(cards.witcherShared, "witcher3", factions), true);
assert.equal(matches(cards.witcher1Unit, "witcher3", factions), false);
assert.equal(matches(cards.cyberpunkUnit, "witcher3", factions), false);

assert.equal(matches(cards.witcher1Unit, "witcher1", factions), true);
assert.equal(matches(cards.witcherShared, "witcher1", factions), true);
assert.equal(matches(cards.witcherWeather, "witcher1", factions), true);
assert.equal(matches(cards.witcher3Unit, "witcher1", factions), false);
assert.equal(matches(cards.cyberpunkUnit, "witcher1", factions), false);

assert.equal(matches(cards.cyberpunkUnit, "cyberpunk", factions), true);
assert.equal(matches(cards.witcherShared, "cyberpunk", factions), false);
for (const pool of ["witcher1", "witcher3", "cyberpunk", "mixed"]) {
	assert.equal(matches(cards.legacyUnit, pool, factions), false);
	assert.equal(matches(cards.legacySpecial, pool, factions), false);
}

console.log("Draft pool tests passed (Witcher 3, Witcher 1 shared pool, Cyberpunk, legacy exclusion).");
