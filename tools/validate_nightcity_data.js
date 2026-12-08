"use strict";

// Compares the card data in nightcity_data.js with the GDD v4 tables.
// Run: node tools/validate_nightcity_data.js

const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const defaultGdd = ["gwint_night_city_edgerunners_gdd_v4.md", "gwint_night_city_edgerunners_gdd.md"]
	.map(name => path.join(root, "..", "..", name))
	.find(file => fs.existsSync(file));
const gddPath = process.argv[2] || defaultGdd ||
	path.join(root, "..", "..", "gwint_night_city_edgerunners_gdd_v4.md");
const cardListPath = process.argv[3] || path.join(root, "..", "..", "gwint_night_city_karty.md");
if (!fs.existsSync(gddPath)) {
	console.log("GDD file not found, skipping Night City data validation: " + gddPath);
	process.exit(0);
}
const gdd = fs.readFileSync(gddPath, "utf8");
const cardList = fs.existsSync(cardListPath) ? fs.readFileSync(cardListPath, "utf8") : "";
const { ncFactions, ncBrothelFaction, ncSpecialCards, ncSpecialPackage, ncNeutralUnits, ncRules } = new Function(
	fs.readFileSync(path.join(root, "js", "nightcity_data.js"), "utf8") +
	"; return { ncFactions, ncBrothelFaction, ncSpecialCards, ncSpecialPackage, ncNeutralUnits, ncRules };"
)();
const cardDict = new Function(
	fs.readFileSync(path.join(root, "js", "cards.js"), "utf8") + "; return card_dict;"
)();

const gddSectionKeys = {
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
	"Morale": "morale", "Czystka": "scorch", "Zręczność": "agile",
	"Róg: ×2 dla innych zwykłych jednostek w rzędzie": "horn"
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

console.log("Validating Night City data:");

let current = null, inTable = false;
for (const raw of gdd.split(/\r?\n/)) {
	const line = raw.trim();
	const section = line.match(/^###\s+(4\.\d+\.[^(\n]+?)(?:\s*\(|\s*$)/);
	if (section) {
		current = gddSectionKeys[section[1].trim()] || null;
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

if (cardList) {
	const listSection = heading => cardList.split(/^## /m).find(s => s.startsWith(heading));
	const cleanName = cell => cell.replace(/^\*\*|\*\*$/g, "");
	const parseTable = section => (section || "").split(/\r?\n/)
		.map(raw => raw.trim())
		.filter(line => line.startsWith("| **"))
		.map(line => line.split("|").slice(1, -1).map(cell => cell.trim()));
	const listRowKeys = Object.assign({}, rowKeys, {
		"Ulice / Ogień": "street|fire",
		"Bliskie starcie": "close",
		"Daleki zasięg": "ranged",
		"Oblężnicze": "siege",
		"Bliskie / Daleki": "agile",
		"Daleki zasięg + Oblężnicze": "ranged|siege",
		"Dowolne": ""
	});

	const cardListFactionSections = {
		"1. V i ekipa": "crew",
		"2. Edgerunnerzy (S1 + S2)": "edgerunners",
		"3. Korporacje": "corps",
		"4. Gangi Night City": "gangs",
		"5. Legendy i Blackwall": "legends"
	};
	const expectedPerks = {
		crew: "drawOnWin",
		edgerunners: "reviveRound3",
		corps: "winsTies",
		gangs: "keepRandomRound1",
		legends: "chooseFirst"
	};
	const ncAbilityMap = Object.assign({}, abilityMap, { "Zręczność": "agile" });
	const ncLeaderRow = name => rowKeys[name];

	function abilityForNcLeader(text) {
		let match = text.match(/kartę \*\*(.+?)\*\*/);
		if (match) return ["playSpecial", match[1]];
		match = text.match(/rzędzie \*\*(.+?)\*\*/);
		if (text.includes("Wzmocnienie ×2") && match)
			return ["rowBuff", ncLeaderRow(match[1])];
		if (text.includes("niszczysz najsilniejsze") && match)
			return ["rowCleave", ncLeaderRow(match[1])];
		if (text.includes("Odrzucasz 2 karty")) return ["tutor", undefined];
		if (text.includes("Bierzesz na rękę 1 zwykłą jednostkę")) return ["reviveToHand", undefined];
		if (text.includes("Podglądasz 3 losowe karty z ręki")) return ["peekHand", undefined];
		if (text.includes("Podglądasz 3 górne karty talii")) return ["peekDeck", undefined];
		if (text.includes("Anulujesz niewykorzystaną zdolność dowódcy")) return ["cancelLeader", undefined];
		return undefined;
	}

	for (const [heading, key] of Object.entries(cardListFactionSections)) {
		const section = listSection(heading);
		const faction = ncFactions[key];
		if (!section) {
			console.error(`  ✗ Card list section missing: ${heading}`);
			failures++;
			continue;
		}

		const rows = parseTable(section);
		const listed = [];
		for (const cells of rows) {
			if (cells.length < 5) continue;
			const name = cleanName(cells[0]);
			const ability = ncAbilityMap[cells[3]];
			const pair = cells[3].match(pairRe);
			const resolvedAbility = pair
				? "pair:" + cleanName(pair[1])
				: ability;
			if (resolvedAbility === undefined) {
				console.error(`  ✗ Unknown ${faction.name} ability in card list: ${cells[3]} (${name})`);
				failures++;
				continue;
			}
			listed.push([name, Number(cells[1]), listRowKeys[cells[2]], resolvedAbility, Number(cells[4])]);
		}
		expect(listed.map(unit => unit[0]), faction.units.map(unit => unit[0]), `${key}: card names and order`);
		expect(listed.length, faction.units.length, `${key}: card-list unit rows`);
		expect(listed.reduce((sum, unit) => sum + unit[4], 0), 22, `${key}: card-list copies`);
		for (const wanted of listed) {
			const data = faction.units.find(unit => unit[0] === wanted[0]);
			if (!data) {
				console.error(`  ✗ ${faction.name} card missing from data: ${wanted[0]}`);
				failures++;
				continue;
			}
			expect([data[1], data[2], data[3], data[4]], wanted.slice(1), `${key} / ${wanted[0]}`);
		}

		const leaderLines = [...section.matchAll(/^\*\s+\*\*([^*]+):\*\*\s*(.+)$/gm)]
			.filter(match => match[1] !== "Pasywka");
		const leaderNames = leaderLines.map(match => match[1]);
		expect(faction.leaders.map(leader => leader.name), leaderNames, `${key}: leader names and order`);
		for (const line of leaderLines) {
			const leader = faction.leaders.find(entry => entry.name === line[1]);
			const ability = abilityForNcLeader(line[2]);
			if (!leader || !ability) {
				console.error(`  ✗ Could not map ${faction.name} leader ability: ${line[1]}`);
				failures++;
				continue;
			}
			expect([leader.key, leader.value], ability, `${key} leader / ${leader.name}`);
		}
		expect(faction.perkKey, expectedPerks[key], `${key}: passive ability`);
		console.log(`  ${faction.name}: ${listed.length} units, ${listed.reduce((sum, unit) => sum + unit[4], 0)} copies, ${leaderNames.length} leaders checked`);
	}

	const ncWeatherSection = listSection("Pogoda (Night City)");
	const ncSpecialSection = listSection("Specjalne (Night City)");
	const checkNightCityPackage = (section, heading, expectedNames) => {
		if (!section) {
			console.error(`  ✗ Card list section missing: ${heading}`);
			failures++;
			return;
		}
		const rows = parseTable(section);
		const listedNames = rows.map(cells => cleanName(cells[0]));
		expect(listedNames, expectedNames, `${heading}: names and order`);
		for (const cells of rows) {
			if (cells.length < 4) continue;
			const name = cleanName(cells[0]);
			const data = ncSpecialCards[name];
			if (!data) {
				console.error(`  ✗ Night City package card missing from data: ${name}`);
				failures++;
				continue;
			}
			expect(data.count, Number(cells[1]), `${heading} / ${name}: copies`);
			expect(data.row || "", listRowKeys[cells[2]], `${heading} / ${name}: row`);
		}
	};
	checkNightCityPackage(ncWeatherSection, "Pogoda (Night City)", [
		"Towerfall", "Synapse Burnout", "Memory Relapse", "Peace Offering"
	]);
	checkNightCityPackage(ncSpecialSection, "Specjalne (Night City)", [
		"Take Control", "Adrenaline Converter", "Cyberpsychosis"
	]);
	const neutralSection = cardList.split(/^## /m).find(s => s.startsWith("Neutralne"));
	const listed = [];
	for (const raw of (neutralSection || "").split(/\r?\n/)) {
		const line = raw.trim();
		if (!line.startsWith("| **")) continue;
		const cells = line.split("|").slice(1, -1).map(s => s.trim());
		if (cells.length < 5) continue;
		const name = cleanName(cells[0]);
		const power = Number(cells[1]);
		const row = rowKeys[cells[2]];
		const ability = abilityMap[cells[3]];
		const copies = Number(cells[4]);
		if (ability === undefined) {
			console.error(`  ✗ Unknown neutral ability in card list: ${cells[3]} (${name})`);
			failures++;
			continue;
		}
		listed.push([name, power, row, ability, copies]);
	}
	expect(listed.length, 8, "neutral card count");
	for (const wanted of listed) {
		const data = ncNeutralUnits.find(u => u[0] === wanted[0]);
		if (!data) {
			console.error(`  ✗ Neutral card missing from data: ${wanted[0]}`);
			failures++;
			continue;
		}
		expect(data, wanted, `neutral / ${wanted[0]}`);
	}
	console.log(`  Neutral cards: ${listed.length} checked against the card list`);

	const brothelSection = listSection("6. Brothel");
	if (!brothelSection) {
		console.error("  ✗ Brothel section missing from the card list");
		failures++;
	} else {
		const brothelRowKeys = {
			"Bliskie starcie": "close", "Daleki zasięg": "ranged",
			"Oblężnicze": "siege", "Bliskie / Daleki": "agile"
		};
		const brothelAbility = (cell, name) => {
			if (cell === "Zręczność") return ""; // agile is stored in the row field
			if (cell === "Bohater, Morale") return "hero,morale";
			if (cell === "Bohater, Pożoga w bliskim starciu rywala (suma co najmniej 10)") return "hero,scorch_c";
			if (cell === "Pożoga w dystansie rywala (suma co najmniej 10)") return "scorch_r";
			if (cell === "Więź: Elf + Half-Elf") return name === "Elf" ? "pair:Half-Elf" : "pair:Elf";
			if (cell === "Więź: Peasant Women")
				return name === "Peasant Woman (Outskirts)"
					? "pair:Peasant Woman (Murky Waters)" : "pair:Peasant Woman (Outskirts)";
			return abilityMap[cell];
		};

		const leaderRows = [];
		const unitRows = [];
		for (const raw of brothelSection.split(/\r?\n/)) {
			const line = raw.trim();
			if (!line.startsWith("| **")) continue;
			const cells = line.split("|").slice(1, -1).map(s => s.trim());
			const name = cells[0].replace(/^\*\*|\*\*$/g, "");
			if (cells.length === 3) {
				leaderRows.push(name);
				continue;
			}
			if (cells.length < 5) continue;
			const ability = brothelAbility(cells[3], name);
			if (ability === undefined) {
				console.error(`  ✗ Unknown Brothel ability in card list: ${cells[3]} (${name})`);
				failures++;
				continue;
			}
			unitRows.push([name, Number(cells[1]), brothelRowKeys[cells[2]], ability, Number(cells[4])]);
		}
		expect(ncBrothelFaction.leaders.map(l => l.name), leaderRows, "Brothel leader names");
		expect(unitRows.length, 24, "Brothel unit rows");
		expect(unitRows.reduce((sum, u) => sum + u[4], 0), 27, "Brothel unit copies");
		for (const wanted of unitRows) {
			const data = ncBrothelFaction.units.find(u => u[0] === wanted[0]);
			if (!data) {
				console.error(`  ✗ Brothel card missing from data: ${wanted[0]}`);
				failures++;
				continue;
			}
			expect([data[1], data[2], data[3], data[4]], wanted.slice(1), `brothel / ${wanted[0]}`);
		}
		console.log(`  Brothel: ${unitRows.length} unit rows (${unitRows.reduce((sum, u) => sum + u[4], 0)} cards) and ${leaderRows.length} leaders checked`);
	}

	const witcher3AbilityMap = {
		"—": "",
		"Bohater": "hero",
		"Bohater, Medyk": "hero,medic",
		"Bohater, Szpieg": "hero,spy",
		"Bohater, przyzywa Roach": "hero,muster",
		"Braterstwo": "muster",
		"Pożoga w bliskim starciu rywala (suma co najmniej 10)": "scorch_c",
		"Zręczność, Morale": "morale",
		"Róg dowódcy w swoim rzędzie": "horn",
		"Po zejściu ze stołu przyzywa Bovine Defense Force": "avenger",
		"Tylko przyzywana przez Cow": ""
	};
	const witcher3NeutralSection = listSection("Neutralne (Wiedźmin 3)");
	if (!witcher3NeutralSection) {
		console.error("  ✗ Card list section missing: Neutralne (Wiedźmin 3)");
		failures++;
	} else {
		const rows = parseTable(witcher3NeutralSection);
		for (const cells of rows) {
			if (cells.length < 5) continue;
			const name = cleanName(cells[0]);
			const wanted = [
				Number(cells[1]),
				listRowKeys[cells[2]],
				witcher3AbilityMap[cells[3]],
				cells[4] === "—" ? 0 : Number(cells[4])
			];
			if (wanted[2] === undefined) {
				console.error(`  ✗ Unknown Witcher 3 neutral ability: ${cells[3]} (${name})`);
				failures++;
				continue;
			}
			const data = cardDict.find(card => card.name === name && card.deck === "neutral");
			if (!data) {
				console.error(`  ✗ Witcher 3 neutral card missing from data: ${name}`);
				failures++;
				continue;
			}
			expect(
				[Number(data.strength), data.row, data.ability.split(/\s+/).filter(Boolean).join(","), Number(data.count)],
				wanted,
				`Witcher 3 neutral / ${name}`
			);
		}
		expect(rows.length, 16, "Witcher 3 neutral card rows");
	}

	const witcher3WeatherRows = {
		"Biting Frost": "close",
		"Impenetrable Fog": "ranged",
		"Torrential Rain": "siege",
		"Skellige Storm": "ranged|siege",
		"Clear Weather": ""
	};
	const checkWitcher3Package = (heading, deck, expectedNames, expectedRows = {}) => {
		const section = listSection(heading);
		if (!section) {
			console.error(`  ✗ Card list section missing: ${heading}`);
			failures++;
			return;
		}
		const rows = parseTable(section);
		expect(rows.map(cells => cleanName(cells[0])), expectedNames, `${heading}: names and order`);
		for (const cells of rows) {
			if (cells.length < 4) continue;
			const name = cleanName(cells[0]);
			const data = cardDict.find(card => card.name === name && card.deck === deck);
			if (!data) {
				console.error(`  ✗ ${heading} card missing from data: ${name}`);
				failures++;
				continue;
			}
			expect(Number(data.count), Number(cells[1]), `${heading} / ${name}: copies`);
			if (expectedRows[name] !== undefined)
				expect(expectedRows[name], listRowKeys[cells[2]], `${heading} / ${name}: row`);
		}
	};
	checkWitcher3Package("Pogoda (Wiedźmin 3)", "weather", [
		"Biting Frost", "Impenetrable Fog", "Torrential Rain", "Skellige Storm", "Clear Weather"
	], witcher3WeatherRows);
	checkWitcher3Package("Specjalne (Wiedźmin 3)", "special", [
		"Decoy", "Commander's Horn", "Scorch", "Mardroeme"
	]);

	const packageFromArray = Object.fromEntries(ncSpecialPackage);
	expect(
		packageFromArray,
		Object.fromEntries(Object.entries(ncSpecialCards).map(([name, info]) => [name, info.count])),
		"Night City special package entries"
	);
}
expect(ncBrothelFaction.perkKey, "drawOnLoss", "Brothel perk key");
expect(ncRules.scenarios.length, 9, "S01–S09 scenario count");

if (failures) {
	console.error(`\n${failures} mismatches with the GDD.`);
	process.exit(1);
}
console.log("\nCard data matches all supplied reference tables.");
