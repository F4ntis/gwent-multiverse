"use strict";

/**
 * Star Wars decks — data from the Star Wars card list (gwint_night_city_karty.md, sections 7-11 + neutral/weather/special).
 * Machine copy of the design tables. The adapter (starwars.js) maps this onto the engine.
 */

const swRows = ["close", "ranged", "siege"];
const swRowNames = { close: "Close Combat", ranged: "Ranged", siege: "Siege" };

const swSpecialPackage = [
	["Mind Trick", 2],
	["Rally Cry", 1],
	["Superlaser", 1],
	["Sandstorm", 2],
	["Asteroid Field", 2],
	["Ion Storm", 2],
	["Clear Skies", 1]
];

const swFactions = {
	rebels: {
		name: "Rebels and Jedi",
		perk: "Spark of Hope: your Morale cards give +2 instead of +1.",
		perkKey: "morale2",
		style: "Morale support and pair synergy.",
		leaders: [
			{ name: "Yoda", key: "playSpecial", value: "Asteroid Field", description: "Play Asteroid Field from your deck." },
			{ name: "Leia Organa", key: "rowBuff", value: "ranged", description: "Double the strength of your Ranged row until the end of the round." },
			{ name: "Mace Windu", key: "rowCleave", value: "close", description: "If the opponent's ordinary units in Close Combat total at least 10, destroy the strongest of them." },
			{ name: "Mon Mothma", key: "tutor", description: "Discard 2 cards, then take any 1 card from your deck and shuffle your deck." }
		],
		units: [
			["Luke Skywalker", 15, "close", "hero", 1],
			["Obi-Wan Kenobi", 10, "close", "hero", 1],
			["Anakin Skywalker", 10, "close", "hero", 1],
			["Padmé Amidala", 7, "ranged", "hero,medic", 1],
			["Lando Calrissian", 5, "ranged", "spy", 1],
			["Bail Organa", 4, "siege", "spy", 1],
			["Jar Jar Binks", 2, "ranged", "spy", 1],
			["2-1B Medical Droid", 5, "ranged", "medic", 1],
			["Barriss Offee", 3, "ranged", "medic", 1],
			["Logray", 1, "close", "medic", 1],
			["Han Solo", 4, "ranged", "pair:Chewbacca", 1],
			["Chewbacca", 4, "ranged", "pair:Han Solo", 1],
			["Wedge Antilles", 3, "siege", "pair:Biggs Darklighter", 1],
			["Biggs Darklighter", 3, "siege", "pair:Wedge Antilles", 1],
			["Wicket W. Warrick", 2, "close", "morale", 1],
			["Admiral Ackbar", 2, "siege", "morale", 1],
			["Kit Fisto", 4, "close", "scorch", 1],
			["Qui-Gon Jinn", 6, "close|ranged", "agile", 1],
			["Ki-Adi-Mundi", 5, "close", "", 1],
			["Plo Koon", 5, "close", "", 1],
			["Red Squadron", 5, "siege", "", 1],
			["Rogue Squadron", 5, "siege", "", 1]
		]
	},
	empire: {
		name: "Empire and Sith",
		perk: "Iron Discipline: weather cannot reduce the strength of your ordinary units below 2.",
		perkKey: "weatherFloor2",
		style: "Bonded troops and resilient board control.",
		leaders: [
			{ name: "Emperor Palpatine", key: "playSpecial", value: "Ion Storm", description: "Play Ion Storm from your deck." },
			{ name: "Grand Moff Tarkin", key: "rowBuff", value: "siege", description: "Double the strength of your Siege row until the end of the round." },
			{ name: "Admiral Piett", key: "rowCleave", value: "ranged", description: "If the opponent's ordinary units in Ranged total at least 10, destroy the strongest of them." },
			{ name: "General Veers", key: "peekHand", description: "Look at 3 random cards in your opponent's hand." }
		],
		units: [
			["Darth Vader", 15, "close", "hero", 1],
			["Darth Maul", 10, "close", "hero", 1],
			["Count Dooku", 10, "close", "hero", 1],
			["Asajj Ventress", 7, "close", "hero,medic", 1],
			["Nute Gunray", 5, "siege", "spy", 1],
			["Moff Jerjerrod", 4, "siege", "spy", 1],
			["Viper Probe Droid", 2, "ranged", "spy", 1],
			["Mother Talzin", 5, "ranged", "medic", 1],
			["Cornelius Evazan", 3, "ranged", "medic", 1],
			["Seventh Sister", 1, "close", "medic", 1],
			["Stormtrooper", 4, "close", "bond", 3],
			["TIE Fighter", 5, "siege", "bond", 2],
			["Admiral Ozzel", 4, "siege", "scorch", 1],
			["Captain Needa", 2, "siege", "morale", 1],
			["Admiral Motti", 2, "siege", "morale", 1],
			["Biker Scout", 5, "close|ranged", "agile", 1],
			["AT-ST Walker", 5, "siege", "", 1],
			["Emperor's Royal Guard", 4, "close", "", 1],
			["Snowtrooper", 4, "close", "", 1]
		]
	},
	clones: {
		name: "Republic Clones",
		perk: "Brotherhood: once per match, when you play a Brotherhood card, draw 1 card.",
		perkKey: "brotherhoodDraw",
		style: "Muster swarms and clone synergy.",
		leaders: [
			{ name: "Commander Wolffe", key: "playSpecial", value: "Sandstorm", description: "Play Sandstorm from your deck." },
			{ name: "Commander Gree", key: "rowBuff", value: "ranged", description: "Double the strength of your Ranged row until the end of the round." },
			{ name: "Commander Bly", key: "rowCleave", value: "ranged", description: "If the opponent's ordinary units in Ranged total at least 10, destroy the strongest of them." },
			{ name: "Commander Fox", key: "tutor", description: "Discard 2 cards, then take any 1 card from your deck and shuffle your deck." }
		],
		units: [
			["Captain Rex", 15, "close", "hero", 1],
			["Commander Cody", 10, "close", "hero", 1],
			["Fives", 10, "ranged", "hero", 1],
			["Kix", 7, "ranged", "hero,medic", 1],
			["Echo", 5, "ranged", "spy", 1],
			["Commander Neyo", 4, "siege", "spy", 1],
			["Commander Gregor", 2, "ranged", "spy", 1],
			["Ahsoka Tano", 5, "ranged", "medic", 1],
			["Nala Se", 3, "siege", "medic", 1],
			["Tup", 1, "close", "medic", 1],
			["501st Trooper", 4, "close", "muster", 3],
			["212th Trooper", 5, "ranged", "muster", 3],
			["Wrecker", 4, "close", "scorch", 1],
			["Jesse", 2, "close", "morale", 1],
			["Hardcase", 2, "ranged", "morale", 1],
			["Hunter", 5, "close|ranged", "agile", 1],
			["Tech", 4, "ranged", "", 1],
			["Crosshair", 4, "ranged", "", 1]
		]
	},
	hunters: {
		name: "Bounty Hunters",
		perk: "Contract: the first time you play a Spy in a match, draw an extra card.",
		perkKey: "spyDraw",
		style: "Pair hunters and risky spy plays.",
		leaders: [
			{ name: "Bossk", key: "playSpecial", value: "Asteroid Field", description: "Play Asteroid Field from your deck." },
			{ name: "Dengar", key: "rowBuff", value: "ranged", description: "Double the strength of your Ranged row until the end of the round." },
			{ name: "Fennec Shand", key: "peekHand", description: "Look at 3 random cards in your opponent's hand." },
			{ name: "Black Krrsantan", key: "rowCleave", value: "siege", description: "If the opponent's ordinary units in Siege total at least 10, destroy the strongest of them." }
		],
		units: [
			["Boba Fett", 15, "ranged", "hero", 1],
			["Din Djarin", 10, "close", "hero", 1],
			["Jango Fett", 10, "ranged", "hero", 1],
			["Cad Bane", 7, "ranged", "hero,medic", 1],
			["Zam Wesell", 5, "close", "spy", 1],
			["Greedo", 4, "ranged", "spy", 1],
			["Toro Calican", 2, "ranged", "spy", 1],
			["IG-11", 5, "ranged", "medic", 1],
			["Migs Mayfeld", 3, "close", "medic", 1],
			["Cassie Cryar", 1, "close", "medic", 1],
			["Zuckuss", 4, "ranged", "pair:4-LOM", 1],
			["4-LOM", 4, "ranged", "pair:Zuckuss", 1],
			["Greef Karga", 4, "ranged", "pair:Cara Dune", 1],
			["Cara Dune", 4, "close", "pair:Greef Karga", 1],
			["Embo", 4, "close", "scorch", 1],
			["Moralo Eval", 2, "siege", "morale", 1],
			["Latts Razzi", 2, "ranged", "morale", 1],
			["Beilert Valance", 5, "close|ranged", "agile", 1],
			["Aurra Sing", 6, "ranged", "", 1],
			["Ketsu Onyo", 6, "close", "", 1],
			["Durge", 4, "close", "", 1],
			["Castas", 3, "ranged", "", 1]
		]
	},
	droids: {
		name: "Droids and Machines",
		perk: "Repair Protocol: at the start of rounds 2 and 3, revive 1 random ordinary unit with strength 3 or less from your graveyard.",
		perkKey: "reviveRound23",
		style: "Bonded droids and small-unit repairs.",
		leaders: [
			{ name: "C-3PO", key: "playSpecial", value: "Ion Storm", description: "Play Ion Storm from your deck." },
			{ name: "IG-88", key: "rowCleave", value: "close", description: "If the opponent's ordinary units in Close Combat total at least 10, destroy the strongest of them." },
			{ name: "K-2SO", key: "peekHand", description: "Look at 3 random cards in your opponent's hand." },
			{ name: "OOM-9", key: "rowBuff", value: "ranged", description: "Double the strength of your Ranged row until the end of the round." }
		],
		units: [
			["R2-D2", 15, "ranged", "hero", 1],
			["General Grievous", 10, "close", "hero", 1],
			["Death Star", 10, "siege", "hero", 1],
			["FX-7 Medical Droid", 7, "ranged", "hero,medic", 1],
			["BB-8", 5, "ranged", "spy", 1],
			["R5-D4", 4, "ranged", "spy", 1],
			["Pit Droid", 2, "close", "spy", 1],
			["Chopper", 5, "siege", "medic", 1],
			["R4-P17", 3, "ranged", "medic", 1],
			["Gonk Droid", 1, "close", "medic", 1],
			["B1 Battle Droid", 4, "ranged", "bond", 3],
			["B2 Super Battle Droid", 5, "close", "bond", 2],
			["Destroyer Droid", 4, "close", "scorch", 1],
			["Mouse Droid", 2, "siege", "morale", 1],
			["TC-14", 2, "siege", "morale", 1],
			["AT-RT", 5, "close|ranged", "agile", 1],
			["Hailfire Droid", 5, "siege", "", 1],
			["AAT Tank", 4, "siege", "", 1],
			["MTT Transport", 4, "siege", "", 1]
		]
	}
};

const swSpecialCards = {
	"Mind Trick": { count: 2, description: "Swap an ordinary unit on your side (including a Spy) back to your hand." },
	"Rally Cry": { count: 1, description: "Double the strength of ordinary units in your row until the end of the round." },
	"Superlaser": { count: 1, description: "Destroy the strongest ordinary units on the entire board." },
	"Sandstorm": { count: 2, row: "close", description: "Ordinary units in Close Combat on both sides have 1 power." },
	"Asteroid Field": { count: 2, row: "ranged", description: "Ordinary units in Ranged on both sides have 1 power." },
	"Ion Storm": { count: 2, row: "siege", description: "Ordinary units in Siege on both sides have 1 power." },
	"Clear Skies": { count: 1, description: "Remove weather effects." }
};

const swNeutralUnits = [
	["Jabba the Hutt", 10, "siege", "hero", 1],
	["Millennium Falcon", 7, "ranged", "hero", 1],
	["Rancor", 7, "close", "scorch", 1],
	["Wampa", 6, "close", "", 1],
	["Dexter Jettster", 5, "ranged", "medic", 1],
	["Tauntaun", 5, "close|ranged", "agile", 1],
	["Dewback", 4, "close|ranged", "agile", 1],
	["Max Rebo Band", 2, "siege", "horn", 1]
];
