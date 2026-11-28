"use strict";

// Compares the card data in nightcity_data.js with the GDD v4 tables.
// Run: node tools/validate_nightcity_data.js

const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const gddPath = process.argv[2] || path.join(root, "..", "..", "gwint_night_city_edgerunners_gdd_v4.md");
const gdd = fs.readFileSync(gddPath, "utf8");
const { ncFactions, ncSpecialCards, ncRules } = new Function(
	fs.readFileSync(path.join(root, "nightcity_data.js"), "utf8") +
	"; return { ncFactions, ncSpecialCards, ncRules };"
)();

const sectionKeys = {
	"4.1. V i ekipa": "crew",
	"4.2. Edgerunnerzy (S1 + S2)": "edgerunners",
	"4.3. Korporacje": "corps",
	"4.4. Gangi Night City": "gangs",
	"4.5. Legendy i Blackwall": "legends"
};
const rowKeys = { "Ulice": "street", "Ogień zaporowy": "fire", "Sieć i Sprzęt": "net", "Ulice / Ogień": "street|fire" };
const abilityMap = {
	"—": "", "Bohater": "hero", "Bohater, Medyk": "hero,medic",
	"Szpieg": "spy", "Medyk": "medic", "Więź": "bond", "Braterstwo": "muster",
	"Morale": "morale", "Czystka": "scorch", "Zręczność": "agile"
};
const pairRe = /^Para: (.+)$/;

let failures = 0;
function expect(actual, wanted, label) {
	const a = JSON.stringify(actual), b = JSON.stringify(wanted);
	if (a !== b) {
		console.error(`  ✗ ${label}: got ${a}, expected ${b}`);
		failures++;
	}
}

console.log("Validating data against GDD v4:");

let current = null, inTable = false;
for (const raw of gdd.split(/\r?\n/)) {
	const line = raw.trim();
	const section = line.match(/^###\s+(4\.\d+\.[^(\n]+?)(?:\s*\(|\s*$)/);
	if (section) {
		current = sectionKeys[section[1].trim()] || null;
		inTable = false;
		continue;
	}
	if (line.startsWith("#### Talia")) { inTable = true; continue; }
	if (line.startsWith("###") || line.startsWith("---")) { inTable = false; }
	if (!current || !inTable || !line.startsWith("| **")) continue;

	const cells = line.split("|").slice(1, -1).map(s => s.trim());
	if (cells.length < 5) continue;
	const name = cells[0].replace(/^\*\*|\*\*$/g, "");
	const power = Number(cells[1]);
	const row = rowKeys[cells[2]];
	let ability = abilityMap[cells[3]];
	const pair = cells[3].match(pairRe);
	if (pair) ability = "pair:" + pair[1].replace(/^\*\*|\*\*$/g, "");
	const copies = Number(cells[4]);
	if (ability === undefined) {
		console.error(`  ✗ Unknown ability in GDD: ${cells[3]} (${name})`);
		failures++;
		continue;
	}
	const data = ncFactions[current].units.find(u => u[0] === name);
	if (!data) {
		console.error(`  ✗ GDD card missing from data: ${current} / ${name}`);
		failures++;
		continue;
	}
	expect([data[1], data[2], data[3], data[4]], [power, row, ability, copies], `${current} / ${name}`);
}

for (const [key, faction] of Object.entries(ncFactions)) {
	const units = faction.units;
	const total = units.reduce((s, u) => s + u[1] * u[4], 0);
	const noSpy = units.filter(u => u[3] !== "spy").reduce((s, u) => s + u[1] * u[4], 0);
	expect(units.reduce((s, u) => s + u[4], 0), 22, `${key}: card count`);
	expect(total, 110, `${key}: total power`);
	expect(noSpy, 99, `${key}: power without Spies`);
	console.log(`  ${faction.name}: ${units.reduce((s, u) => s + u[4], 0)} cards, ${total} power (${noSpy} without Spies)`);
}

const packageCounts = Object.fromEntries(Object.entries(ncSpecialCards).map(([n, v]) => [n, v.count]));
expect(packageCounts, {
	"Take Control": 2, "Adrenaline Converter": 1, "Cyberpsychosis": 1, "Towerfall": 1,
	"Synapse Burnout": 2, "Memory Relapse": 2, "Peace Offering": 1
}, "special card package");
expect(Object.values(packageCounts).reduce((a, b) => a + b, 0), 10, "special card count");
expect(ncRules.scenarios.length, 9, "S01–S09 scenario count");

if (failures) {
	console.error(`\n${failures} mismatches with the GDD.`);
	process.exit(1);
}
console.log("\nData matches GDD v4.");
