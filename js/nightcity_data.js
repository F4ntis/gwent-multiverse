"use strict";

/**
 * Night City / Edgerunners — data from GDD v4.
 * This is a faithful machine copy of the design document tables.
 * The adapter layer (nightcity.js) maps this data onto Gwent engine structures.
 */

const NC_ROWS = ["street", "fire", "net"];
const NC_ROW_NAMES = { street: "Streets", fire: "Fire Zone", net: "Net & Gear" };

const ncSpecialPackage = [
	["Take Control", 2],
	["Adrenaline Converter", 1],
	["Cyberpsychosis", 1],
	["Towerfall", 1],
	["Synapse Burnout", 2],
	["Memory Relapse", 2],
	["Peace Offering", 1]
];

const ncFactions = {
	crew: {
		name: "Crew",
		perk: "Draw 1 card after winning a round.",
		perkKey: "drawOnWin",
		style: "Support: three Morale cards and two pairs.",
		leaders: [
			{ name: "Rogue Amendiares", key: "playSpecial", value: "Synapse Burnout", description: "Play the Synapse Burnout card from your deck." },
			{ name: "Regina Jones", key: "rowBuff", value: "fire", description: "×2 to your Fire Zone row until the end of the round." },
			{ name: "Mr. Hands", key: "rowCleave", value: "net", description: "If the opponent's the Net & Gear row (Heroes included) totals at least 10, destroy its strongest ordinary units." },
			{ name: "Dexter DeShawn", key: "tutor", description: "Discard 2 cards, then take any 1 card from your deck and shuffle your deck." }
		],
		units: [
			["V", 15, "street", "hero", 1],
			["Johnny Silverhand", 10, "fire", "hero", 1],
			["Panam Palmer", 10, "fire", "hero", 1],
			["Judy Álvarez", 7, "net", "hero,medic", 1],
			["Evelyn Parker", 5, "street", "spy", 1],
			["Nix", 4, "net", "spy", 1],
			["T-Bug", 2, "net", "spy", 1],
			["Viktor Vektor", 5, "net", "medic", 1],
			["Mama Welles", 3, "street", "medic", 1],
			["Misty Olszewski", 1, "fire", "medic", 1],
			["Mitch Anderson", 4, "fire", "pair:Cassidy", 1],
			["Cassidy", 4, "fire", "pair:Mitch Anderson", 1],
			["Denny", 3, "net", "pair:Henry", 1],
			["Henry", 3, "net", "pair:Denny", 1],
			["Kerry Eurodyne", 2, "street", "morale", 1],
			["Carol", 2, "net", "morale", 1],
			["Claire Russell", 3, "street", "morale", 1],
			["River Ward", 4, "fire", "scorch", 1],
			["Jackie Welles", 6, "street", "", 1],
			["Solomon Reed", 6, "street|fire", "agile", 1],
			["Saul Bright", 7, "street", "", 1],
			["Alex Xenakis", 4, "fire", "", 1]
		]
	},
	edgerunners: {
		name: "Edgerunners",
		perk: "At the start of round 3, 2 random ordinary units (not Spies) return from your graveyard to the board.",
		perkKey: "reviveRound3",
		style: "Character pairs: three duets that double each other's power.",
		leaders: [
			{ name: "Maine", key: "playSpecial", value: "Memory Relapse", description: "Play the Memory Relapse card from your deck." },
			{ name: "Faraday", key: "rowBuff", value: "street", description: "×2 to your Streets row until the end of the round." },
			{ name: "Avida", key: "rowCleave", value: "fire", description: "If the opponent's the Fire Zone row (Heroes included) totals at least 10, destroy its strongest ordinary units." },
			{ name: "Kiril", key: "reviveToHand", description: "Return 1 ordinary unit (not a Spy) from your graveyard to your hand." }
		],
		units: [
			["David Martinez", 15, "street", "hero", 1],
			["Lucy", 10, "net", "hero", 1],
			["Weak", 10, "fire", "hero", 1],
			["Talia", 7, "fire", "hero,medic", 1],
			["Kiwi", 5, "net", "spy", 1],
			["Kitano", 4, "fire", "spy", 1],
			["Roman Carax", 2, "street", "spy", 1],
			["Doc", 5, "net", "medic", 1],
			["Gloria Martinez", 3, "fire", "medic", 1],
			["Jessie", 1, "net", "medic", 1],
			["Rebecca", 5, "fire", "pair:Pilar", 1],
			["Pilar", 5, "fire", "pair:Rebecca", 1],
			["D", 4, "net", "pair:Omi", 1],
			["Omi", 4, "net", "pair:D", 1],
			["Miguel", 3, "street", "pair:Emily", 1],
			["Emily", 3, "street", "pair:Miguel", 1],
			["Falco", 2, "net", "morale", 1],
			["Meshuga", 2, "net", "morale", 1],
			["Dorio", 4, "street", "scorch", 1],
			["Capri", 5, "street|fire", "agile", 1],
			["Katsuo Tanaka", 5, "street", "", 1],
			["Jimmy Kurosaki", 6, "fire", "", 1]
		]
	},
	corps: {
		name: "Corporations",
		perk: "Win rounds that end in a draw.",
		perkKey: "winsTies",
		style: "Bond: two squads of 3 copies.",
		leaders: [
			{ name: "Saburo Arasaka", key: "playSpecial", value: "Towerfall", description: "Play the Towerfall card from your deck." },
			{ name: "Rosalind Myers", key: "rowBuff", value: "net", description: "×2 to your Net & Gear row until the end of the round." },
			{ name: "Yorinobu Arasaka", key: "rowCleave", value: "street", description: "If the opponent's the Streets row (Heroes included) totals at least 10, destroy its strongest ordinary units." },
			{ name: "Hanako Arasaka", key: "peekHand", description: "Look at 3 random cards in your opponent's hand." }
		],
		units: [
			["Adam Smasher", 15, "street", "hero", 1],
			["Goro Takemura", 10, "street", "hero", 1],
			["Sandayu Oda", 10, "street", "hero", 1],
			["Songbird", 7, "net", "hero,medic", 1],
			["Anders Hellman", 5, "net", "spy", 1],
			["Bryce Mosley", 4, "fire", "spy", 1],
			["Hacked Corpo", 2, "fire", "spy", 1],
			["Trauma Team Operatives", 5, "fire", "medic", 1],
			["Field Operator", 3, "net", "medic", 1],
			["Emergency Atlus", 1, "net", "medic", 1],
			["Corpo Security", 4, "street", "bond", 3],
			["MaxTac Squadron", 5, "fire", "bond", 3],
			["Meredith Stout", 4, "street", "scorch", 1],
			["Anthony Gilchrist", 2, "net", "morale", 1],
			["Susan Abernathy", 2, "fire", "morale", 1],
			["Arthur Jenkins", 3, "net", "", 1],
			["MaxTac Heavy", 5, "net", "", 1],
			["Minotaur", 5, "street|fire", "agile", 1]
		]
	},
	gangs: {
		name: "Night City Gangs",
		perk: "After round 1, a random ordinary unit (not a Spy) stays on the board.",
		perkKey: "keepRandomRound1",
		style: "Brotherhood: two groups of 3 copies.",
		leaders: [
			{ name: "Sasquatch", key: "playSpecial", value: "Synapse Burnout", description: "Play the Synapse Burnout card from your deck." },
			{ name: "Jotaro Shobo", key: "rowBuff", value: "street", description: "×2 to your Streets row until the end of the round." },
			{ name: "Padre", key: "rowCleave", value: "fire", description: "If the opponent's the Fire Zone row (Heroes included) totals at least 10, destroy its strongest ordinary units." },
			{ name: "Wakako Okada", key: "peekDeck", description: "Look at the top 3 cards of your deck, draw 1, and put the rest on the bottom." }
		],
		units: [
			["Kurt Hansen", 15, "fire", "hero", 1],
			["Royce", 10, "street", "hero", 1],
			["Placide", 10, "net", "hero", 1],
			["Maman Brigitte", 7, "net", "hero,medic", 1],
			["Jacked-In Voodoo Boy", 5, "net", "spy", 1],
			["Pepe Najarro", 4, "street", "spy", 1],
			["Mox Inciters", 2, "fire", "spy", 1],
			["Sketchy Ripper", 5, "net", "medic", 1],
			["Fingers", 3, "fire", "medic", 1],
			["Heywood Ripperdoc", 1, "street", "medic", 1],
			["Japantown Jonin", 4, "street", "muster", 3],
			["Valentino Guerrera", 4, "fire", "muster", 3],
			["Dum Dum", 4, "street", "scorch", 1],
			["Susie Q", 2, "fire", "morale", 1],
			["Rita Wheeler", 3, "net", "morale", 1],
			["Ozob Bozo", 5, "fire", "", 1],
			["Brick", 5, "net", "", 1],
			["Animals Wrecker", 5, "street|fire", "agile", 1]
		]
	},
	legends: {
		name: "Legends & Blackwall",
		perk: "You decide who starts round 1.",
		perkKey: "chooseFirst",
		style: "Mix: one Brotherhood group and one Bond pair.",
		leaders: [
			{ name: "Richard Night", key: "playSpecial", value: "Memory Relapse", description: "Play the Memory Relapse card from your deck." },
			{ name: "Mr. Blue Eyes", key: "rowBuff", value: "net", description: "×2 to your Net & Gear row until the end of the round." },
			{ name: "Garry the Prophet", key: "rowCleave", value: "net", description: "If the opponent's the Net & Gear row (Heroes included) totals at least 10, destroy its strongest ordinary units." },
			{ name: "Nancy Hartley", key: "cancelLeader", description: "Cancel your opponent's unused leader ability." }
		],
		units: [
			["Morgan Blackhand", 15, "street", "hero", 1],
			["Alt Cunningham", 10, "net", "hero", 1],
			["Rache Bartmoss", 10, "net", "hero", 1],
			["Spider Murphy", 7, "fire", "hero,medic", 1],
			["Lizzy Wizzy", 5, "fire", "spy", 1],
			["Pacifica Netrunner", 4, "street", "spy", 1],
			["Sasha Yakovleva", 2, "net", "spy", 1],
			["Nina Kraviz", 5, "net", "medic", 1],
			["Cassius Ryder", 3, "fire", "medic", 1],
			["Charles Bucks", 1, "street", "medic", 1],
			["Octant", 4, "net", "muster", 3],
			["Psycho Squad", 5, "fire", "bond", 2],
			["La Llorona", 4, "street", "scorch", 1],
			["Brendan", 2, "street", "morale", 1],
			["Delamain", 2, "net", "morale", 1],
			["Santiago", 6, "street", "", 1],
			["Skippy", 5, "street|fire", "agile", 1],
			["Swordwise Huscle", 4, "fire", "", 1],
			["Secondhand Bombus", 3, "street", "", 1]
		]
	}
};

const ncSpecialCards = {
	"Take Control": {
		count: 2,
		description: "Swap an ordinary unit on your side (including a Spy) back to your hand. The replacement token has 0 power."
	},
	"Adrenaline Converter": {
		count: 1,
		description: "×2 to ordinary units in your row until the end of the round."
	},
	"Cyberpsychosis": {
		count: 1,
		description: "Destroy the strongest ordinary units on the entire board."
	},
	"Towerfall": {
		count: 1,
		row: "street",
		description: "Ordinary units in the Streets of both sides have 1 power."
	},
	"Synapse Burnout": {
		count: 2,
		row: "fire",
		description: "Same for the Fire Zone."
	},
	"Memory Relapse": {
		count: 2,
		row: "net",
		description: "Same for the Net & Gear row."
	},
	"Peace Offering": {
		count: 1,
		description: "Remove row effects."
	}
};

// Neutral units shared by all Night City decks. Maximum 2 different cards per
// deck, each replacing one faction unit. Values follow the card list exactly.
const ncNeutralUnits = [
	["Muamar Reyes", 10, "street", "hero", 1],
	["Caliber", 7, "fire", "hero", 1],
	["MaxTac AV", 7, "net", "scorch", 1],
	["El Sombrerón", 6, "street", "", 1],
	["Nadia", 5, "fire", "medic", 1],
	["Delamain Cab", 5, "street|fire", "agile", 1],
	["Riding Nomad", 4, "street|fire", "agile", 1],
	["Rockn' Rockerboy", 2, "net", "horn", 1]
];

// Brothel deck (Witcher 1, card list section 6). It is a Witcher deck:
// it uses the Witcher 3 neutral/weather/special package and never Night City
// cards. Rows use the classic close/ranged/siege names.
const ncBrothelFaction = {
	name: "Brothel",
	perk: "Draw 1 card after losing a round.",
	perkKey: "drawOnLoss",
	style: "A Witcher 1 deck: uses The Witcher 3 neutral, weather and special cards.",
	leaders: [
		{ name: "Geralt of Rivia", key: "weatherOrClear", description: "Play any weather card from your deck, or remove all weather effects." },
		{ name: "Dandelion", key: "rowBuff", value: "close", description: "Double the strength of non-Hero units in your Close Combat row until the end of the round." },
		{ name: "Zoltan Chivay", key: "reviveRandom", description: "Revive 1 random unit from your graveyard (no Heroes)." },
		{ name: "Vincent Meis", key: "rowCleave", value: "siege", description: "If the opponent's siege row (Heroes included) totals at least 10, destroy its strongest ordinary units." }
	],
	units: [
		["Triss Merigold", 10, "ranged", "hero", 1],
		["Shani", 7, "ranged", "hero,medic", 1],
		["Lady of the Lake", 10, "siege", "hero,morale", 1],
		["Queen of the Night", 8, "close", "hero", 1],
		["Princess Adda", 8, "close", "hero,scorch_c", 1],
		["Abigail", 6, "close", "medic", 1],
		["Toruviel", 6, "agile", "", 1],
		["White Rayla", 6, "close", "", 1],
		["Vesna Hood", 4, "agile", "", 1],
		["Morenn", 5, "agile", "", 1],
		["Sabrina Glevissig", 6, "close", "scorch_r", 1],
		["Blue-Eyed Lass", 5, "ranged", "spy", 1],
		["Rozalind Pankiera", 4, "ranged", "morale", 1],
		["Celina", 3, "ranged", "medic", 1],
		["Elf", 4, "ranged", "pair:Half-Elf", 1],
		["Half-Elf", 4, "ranged", "pair:Elf", 1],
		["Two Nurses", 2, "ranged", "muster", 2],
		["Gossip", 1, "siege", "spy", 1],
		["Town Hall Clerk", 2, "siege", "spy", 1],
		["Noblewoman", 5, "siege", "", 1],
		["Courtesans", 3, "siege", "muster", 2],
		["Peasant Woman (Outskirts)", 2, "siege", "pair:Peasant Woman (Murky Waters)", 1],
		["Peasant Woman (Murky Waters)", 2, "siege", "pair:Peasant Woman (Outskirts)", 1],
		["Prostitutes", 1, "siege", "muster", 2]
	]
};

const ncRules = {
	winRounds: 2,
	handSize: 10,
	redrawLimit: 2,
	rowEffectValue: 1,
	calculateOrder: ["base", "row effect (1)", "Pair/Bond (×2)", "Morale (+1)", "row buff (×2)"],
	rowBuffsDoNotStack: true,
	scenarios: [
		["S01", "Rebecca + Pilar", "10 each, 20 total"],
		["S02", "Rebecca + Pilar + Adrenaline Converter", "20 each, 40 total"],
		["S03", "3× MaxTac Squadron + Synapse Burnout", "2 each, 6 total"],
		["S04", "Falco + Meshuga in one row, no other cards", "3 each, 6 total"],
		["S05", "Play 1 of 3 copies of Japantown Jonin", "3 cards on the board, 12 total"],
		["S06", "Cleave, opponent's ordinary units in that row total 9", "Nothing dies"],
		["S07", "Take Control on an opponent's Spy and replay it", "Draw 2 cards"],
		["S08", "Medic revives a medic, which revives another", "The chain ends after 2 resurrections"],
		["S09", "Hero in a row with a row effect", "Hero power is unchanged"]
	]
};
